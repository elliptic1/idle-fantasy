#!/usr/bin/env python3
"""Apple's half of submitting one version to both stores together (release.yml, job "submit").

  python3 scripts/store-submit.py prepare --version 1.1.4 --out "$GITHUB_OUTPUT"   # writes ios_sid=... play=yes|no
  (the job then uploads to Google Play production with r0adkll/upload-google-play, the Play Action this
   project has always used)
  python3 scripts/store-submit.py send --version 1.1.4 --sid <ios_sid>

Todd 2026-12-16: the same version goes to both stores at the same time, from the same merge, in one workflow
run; only review times differ. The submit job runs prepare, then the Play upload, then send, back to back.
  prepare: everything Apple could refuse, before either store gets anything:
     - is this still the canonical version (newest tag), and does neither store have a newer one?
     - wait for the uploaded iOS build to finish processing;
     - Apple reviews one version at a time, so an older version still waiting for or in review is
       withdrawn (its review submission is cancelled) and moved to this version and build;
     - set What's new and put it in a review submission that is not sent yet.
     If Apple won't take it now (it refuses to withdraw a version mid-review, or it is releasing one), exit 1:
     neither store gets anything, and the hourly sync (scripts/store-sync.py) re-runs the whole run.
  send: send that App Store review submission (seconds after the Play upload).
Re-runnable: a store that already has this version is skipped (play=no, empty ios_sid).
Env: ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8, PLAY_SERVICE_ACCOUNT_JSON. Needs pyjwt, cryptography, requests, google-auth.
"""
import argparse, json, os, subprocess, sys, time
from datetime import datetime, timezone

import jwt, requests

BUNDLE = PKG = 'com.tbse.idlefantasy'
API = 'https://api.appstoreconnect.apple.com/v1/'
PLAY = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/' + PKG
PLAY_UP = 'https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/' + PKG
IN_FLIGHT = {'WAITING_FOR_REVIEW', 'IN_REVIEW', 'PENDING_APPLE_RELEASE', 'PENDING_DEVELOPER_RELEASE',
             'PROCESSING_FOR_APP_STORE', 'READY_FOR_REVIEW', 'ACCEPTED'}
EDITABLE = {'PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED', 'INVALID_BINARY'}
LIVE = {'READY_FOR_SALE', 'READY_FOR_DISTRIBUTION'}


class NotNow(Exception):
    """A store can't take the version right now; nothing was submitted anywhere."""


def vt(s):
    return tuple(int(x) for x in s.split('.'))


def stamp():
    return datetime.now(timezone.utc).strftime('%H:%M:%S UTC')


# ---------- App Store Connect ----------

def asc_headers():
    now = int(time.time())
    tok = jwt.encode({'iss': os.environ['ASC_ISSUER_ID'], 'iat': now, 'exp': now + 1100, 'aud': 'appstoreconnect-v1'},
                     os.environ['ASC_KEY_P8'], algorithm='ES256', headers={'kid': os.environ['ASC_KEY_ID']})
    return {'Authorization': 'Bearer ' + tok, 'Content-Type': 'application/json'}


def call(method, path, body=None, ok=(200, 201, 204)):
    r = requests.request(method, API + path, headers=asc_headers(), json=body, timeout=60)
    if r.status_code not in ok:
        raise RuntimeError(f'{method} {path}: {r.status_code} {r.text[:800]}')
    return r.json() if r.content else {}


def app_id():
    return call('GET', f'apps?filter[bundleId]={BUNDLE}')['data'][0]['id']


def ios_versions(aid):
    return call('GET', f'apps/{aid}/appStoreVersions?filter[platform]=IOS&limit=50')['data']


def st(v):
    return v['attributes']['appStoreState']


def find_build(aid, version, wait=True):
    """`version`'s newest VALID build; with wait, up to 45 min for processing."""
    deadline = time.time() + 45 * 60
    while True:
        res = call('GET', f'builds?filter[app]={aid}&sort=-uploadedDate&limit=10&filter[preReleaseVersion.version]={version}')
        for b in res['data']:
            s = b['attributes']['processingState']
            if s == 'VALID':
                return b
            if s in ('FAILED', 'INVALID'):
                raise RuntimeError(f'iOS build {version} ({b["attributes"]["version"]}) is {s}')
        if not wait or time.time() > deadline:
            return None
        print('waiting for the iOS build to finish processing...')
        time.sleep(60)


def ios_notes(live, version):
    """What's new on iOS: commits since the version iOS players have (scripts/whatsnew.mjs)."""
    tags = subprocess.run(['git', 'tag', '-l', 'v*'], capture_output=True, text=True).stdout.split()
    older = sorted((t for t in tags if t.count('.') == 2 and t[1:].replace('.', '').isdigit() and vt(t[1:]) <= vt(live)),
                   key=lambda t: vt(t[1:]))
    args = ['node', 'scripts/whatsnew.mjs', '--head', f'v{version}', '--out', 'asc-whatsnew']
    if older:
        args[2:2] = ['--base', older[-1]]
    subprocess.run(args, capture_output=True)
    try:
        return open('asc-whatsnew/whatsnew-en-US').read().strip() or 'Bug fixes and polish.'
    except OSError:
        return 'Bug fixes and polish.'


def withdraw(aid, older):
    """Cancel the review submission holding an older version, and wait until that version is editable again."""
    name = older['attributes']['versionString']
    subs = call('GET', f'reviewSubmissions?filter[app]={aid}&filter[platform]=IOS&limit=20')['data']
    live_subs = [s for s in subs if s['attributes']['state'] in ('WAITING_FOR_REVIEW', 'IN_REVIEW', 'UNRESOLVED_ISSUES')]
    if not live_subs:
        raise NotNow(f'iOS {name} is {st(older)} with no review submission to withdraw')
    for s in live_subs:
        try:
            call('PATCH', f'reviewSubmissions/{s["id"]}', {'data': {'type': 'reviewSubmissions', 'id': s['id'],
                                                                    'attributes': {'canceled': True}}})
        except RuntimeError as e:
            raise NotNow(f'Apple would not withdraw iOS {name} ({st(older)}): {e}')
    print(f'withdrew iOS {name} from review ({st(older)}) to replace it with this version')
    for _ in range(30):
        v = next(x for x in ios_versions(aid) if x['id'] == older['id'])
        if st(v) in EDITABLE:
            return v
        time.sleep(10)
    raise NotNow(f'iOS {name} did not leave review after withdrawing it')


def ios_prepare(version):
    """Get `version` ready to send for review. Returns (submission id, version) or None if already submitted."""
    aid = app_id()
    versions = ios_versions(aid)
    mine = [v for v in versions if v['attributes']['versionString'] == version and st(v) in IN_FLIGHT | LIVE]
    if mine:
        print(f'App Store already has {version} ({st(mine[0])})')
        return None
    newer = [v for v in versions if st(v) in IN_FLIGHT | LIVE and vt(v['attributes']['versionString']) > vt(version)]
    if newer:
        raise SystemExit(f'App Store already has a newer version {newer[0]["attributes"]["versionString"]}: not submitting {version}')
    build = find_build(aid, version)
    if not build:
        raise NotNow(f'iOS build {version} has not finished processing')

    flight = [v for v in versions if st(v) in IN_FLIGHT]
    target = None
    for v in flight:
        if st(v) in ('PENDING_APPLE_RELEASE', 'PROCESSING_FOR_APP_STORE', 'ACCEPTED', 'PENDING_DEVELOPER_RELEASE'):
            raise NotNow(f'iOS {v["attributes"]["versionString"]} is approved and being released ({st(v)})')
        target = withdraw(aid, v)
    editable = [target] if target else [v for v in versions if st(v) in EDITABLE]
    attrs = {'versionString': version, 'releaseType': 'AFTER_APPROVAL'}
    if editable:
        vid = editable[0]['id']
        call('PATCH', f'appStoreVersions/{vid}', {'data': {'type': 'appStoreVersions', 'id': vid, 'attributes': attrs}})
    else:
        vid = call('POST', 'appStoreVersions', {'data': {
            'type': 'appStoreVersions', 'attributes': {**attrs, 'platform': 'IOS'},
            'relationships': {'app': {'data': {'type': 'apps', 'id': aid}}}}})['data']['id']
    call('PATCH', f'appStoreVersions/{vid}/relationships/build', {'data': {'type': 'builds', 'id': build['id']}})

    live = [v['attributes']['versionString'] for v in versions if st(v) in LIVE]
    notes = ios_notes(max(live, key=vt) if live else '0.0.0', version)
    for loc in call('GET', f'appStoreVersions/{vid}/appStoreVersionLocalizations')['data']:
        call('PATCH', f'appStoreVersionLocalizations/{loc["id"]}', {'data': {
            'type': 'appStoreVersionLocalizations', 'id': loc['id'], 'attributes': {'whatsNew': notes}}})

    ready = call('GET', f'reviewSubmissions?filter[app]={aid}&filter[platform]=IOS&filter[state]=READY_FOR_REVIEW')['data']
    sid = ready[0]['id'] if ready else call('POST', 'reviewSubmissions', {'data': {
        'type': 'reviewSubmissions', 'attributes': {'platform': 'IOS'},
        'relationships': {'app': {'data': {'type': 'apps', 'id': aid}}}}})['data']['id']
    call('POST', 'reviewSubmissionItems', {'data': {'type': 'reviewSubmissionItems', 'relationships': {
        'reviewSubmission': {'data': {'type': 'reviewSubmissions', 'id': sid}},
        'appStoreVersion': {'data': {'type': 'appStoreVersions', 'id': vid}}}}}, ok=(201, 409))
    print(f'App Store {version} (build {build["attributes"]["version"]}) is ready to send')
    return sid


def ios_send(sid, version):
    """Send the review submission prepare made."""
    # A new version copies the previous screenshots, which can still be processing for a few minutes.
    for attempt in range(10):
        try:
            call('PATCH', f'reviewSubmissions/{sid}', {'data': {'type': 'reviewSubmissions', 'id': sid,
                                                               'attributes': {'submitted': True}}})
            print(f'{stamp()} App Store: submitted {version} for review (released automatically when approved)')
            return
        except RuntimeError as e:
            if attempt == 9:
                raise
            print(f'App Store did not take the submission yet, retrying in 30 s: {e}')
            time.sleep(30)


# ---------- Google Play ----------

def play_session():
    import google.auth.transport.requests
    from google.oauth2 import service_account
    creds = service_account.Credentials.from_service_account_info(
        json.loads(os.environ['PLAY_SERVICE_ACCOUNT_JSON']), scopes=['https://www.googleapis.com/auth/androidpublisher'])
    creds.refresh(google.auth.transport.requests.Request())
    s = requests.Session()
    s.headers['Authorization'] = 'Bearer ' + creds.token
    return s


def play_check(r):
    if r.status_code >= 300:
        raise RuntimeError(f'Play {r.request.method} {r.url.split(PKG)[-1]}: {r.status_code} {r.text[:800]}')
    return r.json() if r.content else {}


def play_production_versions(s=None):
    """Version names of the releases on Play's production track."""
    s = s or play_session()
    eid = play_check(s.post(PLAY + '/edits', json={}))['id']
    try:
        rel = play_check(s.get(f'{PLAY}/edits/{eid}/tracks/production')).get('releases', [])
    finally:
        s.delete(f'{PLAY}/edits/{eid}')
    return [r.get('name', '') for r in rel if r.get('name', '').count('.') == 2 and r['name'].replace('.', '').isdigit()]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('step', choices=['prepare', 'send'])
    ap.add_argument('--version', required=True)
    ap.add_argument('--sid', default='')
    ap.add_argument('--out', default='/dev/stdout', help='prepare: file to append ios_sid= and play= to')
    a = ap.parse_args()
    if a.step == 'send':
        if a.sid:
            ios_send(a.sid, a.version)
        return

    tags = subprocess.run(['git', 'tag', '-l', 'v*'], capture_output=True, text=True).stdout.split()
    newest = max((t[1:] for t in tags if t.count('.') == 2 and t[1:].replace('.', '').isdigit()), key=vt)
    if vt(newest) > vt(a.version):
        sys.exit(f'{a.version} is no longer the canonical version ({newest} is): not submitting it to either store')
    play = play_production_versions()
    if any(vt(x) > vt(a.version) for x in play):
        sys.exit(f'Google Play already has a newer version ({", ".join(play)}): not submitting {a.version}')
    try:
        sid = ios_prepare(a.version)
    except NotNow as e:
        print(f'::error::Not submitted to either store: {e}. The hourly sync re-runs this run.')
        sys.exit(1)
    print(f'Google Play {"already has " + a.version if a.version in play else "gets " + a.version + " next"}')
    with open(a.out, 'a') as f:
        f.write(f'ios_sid={sid or ""}\nplay={"no" if a.version in play else "yes"}\n')


if __name__ == '__main__':
    main()
