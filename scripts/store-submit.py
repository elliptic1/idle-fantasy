#!/usr/bin/env python3
"""Submitting one version: Google Play right away, the App Store through its daily queue.

  python3 scripts/store-submit.py prepare --version 1.1.4 --out "$GITHUB_OUTPUT"   # writes play=yes|no
  (release.yml's submit job then uploads to Google Play production with r0adkll/upload-google-play)

Todd 2026-12-16: every version goes to Google Play as soon as it is built. iOS builds are uploaded to App Store
Connect by every run too, but they collect there and go to Apple at most once a day, as one batch, and only after
Apple approved the last one: scripts/apple-queue.py (hourly) sends them with ios_prepare / ios_send below.
  prepare: is this still the canonical version (newest tag), and does Play not have a newer one?
  ios_prepare: wait for the build to process; put the version, its build and What's new (everything since the
     live version) in a review submission that is not sent yet. Refuses (NotNow) while Apple is releasing one.
  ios_send: send it (released automatically when approved).
Re-runnable: a store that already has this version is skipped (play=no).
Env: ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8, PLAY_SERVICE_ACCOUNT_JSON. Needs pyjwt, cryptography, requests, google-auth.
"""
import argparse, csv, json, os, re, subprocess, sys, time
from datetime import datetime, timezone
from pathlib import Path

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
        raise RuntimeError(f'{method} {path}: {r.status_code} {r.text[:2000]}')
    return r.json() if r.content else {}


def app_id():
    return call('GET', f'apps?filter[bundleId]={BUNDLE}')['data'][0]['id']


def ios_versions(aid):
    return call('GET', f'apps/{aid}/appStoreVersions?filter[platform]=IOS&limit=50')['data']


def st(v):
    return v['attributes']['appStoreState']


def tag_build_code(version):
    """Build number recorded on annotated tag v<version> ('build:<n>'), or None for legacy tags."""
    out = subprocess.run(['git', 'tag', '-l', '--format=%(contents)', f'v{version}'],
                         capture_output=True, text=True).stdout
    m = re.search(r'\bbuild:(\d+)\b', out)
    return int(m.group(1)) if m else None


def find_build(aid, version, wait=True, min_build=None, exact_build=None, timeout_min=45):
    """`version`'s newest VALID build matching optional build-number filter."""
    deadline = time.time() + timeout_min * 60
    while True:
        qs = f'builds?filter[app]={aid}&sort=-uploadedDate&limit=20&filter[preReleaseVersion.version]={version}'
        if exact_build is not None:
            qs += f'&filter[version]={exact_build}'
        res = call('GET', qs)
        for b in res['data']:
            bv = b['attributes'].get('version', '')
            if min_build is not None and (not bv.isdigit() or int(bv) < min_build):
                continue
            s = b['attributes']['processingState']
            if s == 'VALID':
                return b
            if s in ('FAILED', 'INVALID'):
                raise RuntimeError(f'iOS build {version} ({bv}) is {s}')
        if not wait or time.time() > deadline:
            return None
        print('waiting for the iOS build to finish processing...')
        time.sleep(60)


def testflight_distribute(version, build_code, notes_file=None):
    """Wait for a develop build to process, set TestFlight 'What to Test', and attach to internal groups."""
    aid = app_id()
    build = find_build(aid, version, wait=True, exact_build=str(build_code), timeout_min=30)
    if not build:
        raise RuntimeError(f'TestFlight build {version} ({build_code}) did not finish processing in time')
    bid = build['id']
    if notes_file and os.path.exists(notes_file):
        notes = open(notes_file, encoding='utf-8').read().strip() or 'Internal testing build.'
        locs = call('GET', f'builds/{bid}/betaBuildLocalizations')['data']
        en = [l for l in locs if l['attributes'].get('locale') == 'en-US']
        if en:
            call('PATCH', f'betaBuildLocalizations/{en[0]["id"]}', {'data': {
                'type': 'betaBuildLocalizations', 'id': en[0]['id'], 'attributes': {'whatsNew': notes}}})
        else:
            call('POST', 'betaBuildLocalizations', {'data': {
                'type': 'betaBuildLocalizations', 'attributes': {'locale': 'en-US', 'whatsNew': notes},
                'relationships': {'build': {'data': {'type': 'builds', 'id': bid}}}}})
    groups = [g for g in call('GET', f'apps/{aid}/betaGroups?limit=50')['data']
              if g['attributes'].get('isInternalGroup')]
    for g in groups:
        if not g['attributes'].get('hasAccessToAllBuilds', False):
            call('POST', f'betaGroups/{g["id"]}/relationships/builds',
                 {'data': [{'type': 'builds', 'id': bid}]}, ok=(200, 204, 409))
    print(f'TestFlight internal build {version} ({build_code}) ready ({len(groups)} internal group(s))')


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


def game_center_items(aid):
    """Only review resources in this game's shipped catalog, never unrelated drafts."""
    detail = call('GET', f'apps/{aid}/gameCenterDetail')['data']
    for kind in ('Achievement', 'Leaderboard'):
        catalog = Path(__file__).resolve().parents[1] / 'docs' / 'play-games' / (kind.lower() + 's.csv')
        with catalog.open(encoding='utf-8') as rows:
            expected = {BUNDLE + '.' + row['resource_name'] for row in csv.DictReader(rows)}
        path = f"gameCenterDetails/{detail['id']}/gameCenter{kind}sV2?limit=100&include=versions&limit[versions]=50"
        result = call('GET', path)
        versions = {v['id']: v for v in result.get('included', [])}
        for item in result['data']:
            if item['attributes']['vendorIdentifier'] not in expected or item['attributes']['archived']:
                continue
            for ref in item['relationships']['versions']['data']:
                if versions[ref['id']]['attributes']['state'] == 'PREPARE_FOR_SUBMISSION':
                    yield 'gameCenter' + kind + 'Version', ref


def enable_game_center(vid):
    """Before the version joins the review: Apple refuses a Game Center build whose version has it off."""
    gc = call('GET', f'appStoreVersions/{vid}/gameCenterAppVersion')['data']
    if not gc:
        gc = call('POST', 'gameCenterAppVersions', {'data': {
            'type': 'gameCenterAppVersions', 'relationships': {
                'appStoreVersion': {'data': {'type': 'appStoreVersions', 'id': vid}}}}})['data']
    if not gc['attributes']['enabled']:
        call('PATCH', 'gameCenterAppVersions/' + gc['id'], {'data': {
            'type': gc['type'], 'id': gc['id'], 'attributes': {'enabled': True}}})


def prepare_game_center(aid, sid):
    """Run only in the production App Store queue, after the app joins the review."""
    pending = list(game_center_items(aid))
    if not pending:
        return
    included = 'gameCenterAchievementVersion,gameCenterLeaderboardVersion'
    existing = call('GET', f'reviewSubmissions/{sid}/items?limit=200&include={included}')
    attached = {v['id'] for v in existing.get('included', [])}
    for key, ref in pending:
        if ref['id'] in attached:
            continue
        call('POST', 'reviewSubmissionItems', {'data': {'type': 'reviewSubmissionItems', 'relationships': {
            'reviewSubmission': {'data': {'type': 'reviewSubmissions', 'id': sid}},
            key: {'data': {'type': ref['type'], 'id': ref['id']}}}}})
    print(f'Game Center review prepared for {len(pending)} catalog items')


def ios_prepare(version, min_build=None):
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
    build = find_build(aid, version, min_build=min_build)
    if not build:
        raise NotNow(f'iOS build {version} has not finished processing')

    flight = [v for v in versions if st(v) in IN_FLIGHT]
    if flight:
        raise NotNow(f'iOS {flight[0]["attributes"]["versionString"]} is {st(flight[0])}')
    editable = [v for v in versions if st(v) in EDITABLE]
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

    enable_game_center(vid)
    ready = call('GET', f'reviewSubmissions?filter[app]={aid}&filter[platform]=IOS&filter[state]=READY_FOR_REVIEW')['data']
    sid = ready[0]['id'] if ready else call('POST', 'reviewSubmissions', {'data': {
        'type': 'reviewSubmissions', 'attributes': {'platform': 'IOS'},
        'relationships': {'app': {'data': {'type': 'apps', 'id': aid}}}}})['data']['id']
    try:
        call('POST', 'reviewSubmissionItems', {'data': {'type': 'reviewSubmissionItems', 'relationships': {
            'reviewSubmission': {'data': {'type': 'reviewSubmissions', 'id': sid}},
            'appStoreVersion': {'data': {'type': 'appStoreVersions', 'id': vid}}}}})
    except RuntimeError:
        # Fine if an earlier run already attached it. Otherwise Apple refused the version, and this error says why.
        if not call('GET', f'reviewSubmissions/{sid}/items')['data']:
            raise
    prepare_game_center(aid, sid)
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
    ap.add_argument('step', choices=['prepare', 'testflight'])
    ap.add_argument('--version', required=True)
    ap.add_argument('--build', help='build number for testflight')
    ap.add_argument('--notes', help='path to What to Test file for testflight')
    ap.add_argument('--out', default='/dev/stdout', help='file to append play= to')
    a = ap.parse_args()

    if a.step == 'testflight':
        if not a.build:
            sys.exit('--build is required for testflight')
        testflight_distribute(a.version, a.build, a.notes)
        return

    tags = subprocess.run(['git', 'tag', '-l', 'v*'], capture_output=True, text=True).stdout.split()
    newest = max((t[1:] for t in tags if t.count('.') == 2 and t[1:].replace('.', '').isdigit()), key=vt)
    if vt(newest) > vt(a.version):
        sys.exit(f'{a.version} is no longer the canonical version ({newest} is): not submitting it')
    play = play_production_versions()
    if any(vt(x) > vt(a.version) for x in play):
        sys.exit(f'Google Play already has a newer version ({", ".join(play)}): not submitting {a.version}')
    print(f'Google Play {"already has " + a.version if a.version in play else "gets " + a.version + " now"}; '
          'the App Store gets it in the next daily batch (scripts/apple-queue.py)')
    with open(a.out, 'a') as f:
        f.write(f'play={"no" if a.version in play else "yes"}\n')


if __name__ == '__main__':
    main()
