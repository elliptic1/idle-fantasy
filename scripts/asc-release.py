#!/usr/bin/env python3
"""Submit the canonical version's iOS build for App Store review, released automatically once Apple approves it.

  python3 scripts/asc-release.py --version 1.1.2

--version is always the canonical version (the newest vX.Y.Z tag, RELEASING.md): release.yml passes it after
each upload, scripts/store-sync.py hourly. Only that version's build is ever submitted, never "the newest
build", so the App Store can only show a number Play also gets. Safe to run any time; it does nothing when
there is nothing to send.

Apple reviews one version at a time. While a version is waiting for or in review, this leaves the new
build uploaded and exits; the hourly run submits the newest build after Apple finishes. Cancelling a
waiting submission to swap in each new build would reset its place in the queue on every merge, so iOS
would never get reviewed. iOS can therefore skip versions (1.1.2 -> 1.1.5). Each version number has the
same content on both stores.

Env: ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8 (the .p8 file's text). Needs pyjwt, cryptography, requests.
"""
import argparse, os, subprocess, sys, time

import jwt, requests

BUNDLE = 'com.tbse.idlefantasy'
API = 'https://api.appstoreconnect.apple.com/v1/'
IN_FLIGHT = {'WAITING_FOR_REVIEW', 'IN_REVIEW', 'PENDING_APPLE_RELEASE', 'PENDING_DEVELOPER_RELEASE',
             'PROCESSING_FOR_APP_STORE', 'READY_FOR_REVIEW', 'ACCEPTED'}
EDITABLE = {'PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED', 'INVALID_BINARY'}
LIVE = {'READY_FOR_SALE', 'READY_FOR_DISTRIBUTION'}


def vt(s):
    return tuple(int(x) for x in s.split('.'))


def headers():
    now = int(time.time())
    tok = jwt.encode({'iss': os.environ['ASC_ISSUER_ID'], 'iat': now, 'exp': now + 1100, 'aud': 'appstoreconnect-v1'},
                     os.environ['ASC_KEY_P8'], algorithm='ES256', headers={'kid': os.environ['ASC_KEY_ID']})
    return {'Authorization': 'Bearer ' + tok, 'Content-Type': 'application/json'}


def call(method, path, body=None, ok=(200, 201, 204)):
    r = requests.request(method, API + path, headers=headers(), json=body, timeout=60)
    if r.status_code not in ok:
        raise RuntimeError(f'{method} {path}: {r.status_code} {r.text[:800]}')
    return r.json() if r.content else {}


def find_build(aid, version, wait=True):
    """(build, version) of `version`'s newest VALID build; with wait, up to 45 min for processing."""
    deadline = time.time() + 45 * 60
    while True:
        q = (f'builds?filter[app]={aid}&sort=-uploadedDate&limit=10&include=preReleaseVersion'
             f'&filter[preReleaseVersion.version]={version}')
        res = call('GET', q)
        pre = {p['id']: p['attributes']['version'] for p in res.get('included', []) if p['type'] == 'preReleaseVersions'}
        for b in res['data']:
            v = pre.get(b['relationships']['preReleaseVersion']['data']['id'])
            state = b['attributes']['processingState']
            if state == 'VALID':
                return b, v
            if version and state in ('FAILED', 'INVALID'):
                raise RuntimeError(f'build {v} ({b["attributes"]["version"]}) is {state}')
        if not wait or time.time() > deadline:
            return None, None
        print(f'waiting for build {version} to finish processing...')
        time.sleep(60)


def notes_for(base, version):
    """What's new for this version: commits since the version iOS has (scripts/whatsnew.mjs)."""
    tags = subprocess.run(['git', 'tag', '-l', 'v*'], capture_output=True, text=True).stdout.split()
    older = sorted((t for t in tags if t[1:].replace('.', '').isdigit() and vt(t[1:]) <= vt(base)), key=lambda t: vt(t[1:]))
    args = ['node', 'scripts/whatsnew.mjs', '--head', f'v{version}', '--out', 'asc-whatsnew']
    if older:
        args[2:2] = ['--base', older[-1]]
    subprocess.run(args, capture_output=True)
    try:
        return open('asc-whatsnew/whatsnew-en-US').read().strip() or 'Bug fixes and polish.'
    except OSError:
        return 'Bug fixes and polish.'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--version', required=True, help='the canonical version (newest vX.Y.Z tag)')
    ap.add_argument('--no-wait', action='store_true', help='do not wait for the build to finish processing')
    a = ap.parse_args()

    aid = call('GET', f'apps?filter[bundleId]={BUNDLE}')['data'][0]['id']
    versions = call('GET', f'apps/{aid}/appStoreVersions?filter[platform]=IOS&limit=50')['data']
    state = lambda v: v['attributes']['appStoreState']
    num = lambda v: vt(v['attributes']['versionString'])
    shipped = [v for v in versions if state(v) in LIVE | IN_FLIGHT]
    current = max(shipped, key=num) if shipped else None
    cur_s = current['attributes']['versionString'] if current else '0.0.0'
    print(f'App Store: newest live or in review = {cur_s} ({state(current) if current else "-"})')

    flight = [v for v in versions if state(v) in IN_FLIGHT]
    if flight:
        print(f'{flight[0]["attributes"]["versionString"]} is {state(flight[0])}: Apple reviews one version at a time. '
              f'The newest build goes in once that finishes (hourly check).')
        return

    build, ver = find_build(aid, a.version, wait=not a.no_wait)
    if not build:
        print(f'no processed iOS build of {a.version} yet')
        return
    if vt(ver) <= vt(cur_s):
        print(f'newest build {ver} is not newer than {cur_s}: nothing to submit')
        return

    editable = [v for v in versions if state(v) in EDITABLE]
    attrs = {'versionString': ver, 'releaseType': 'AFTER_APPROVAL'}
    if editable:
        vid = editable[0]['id']
        call('PATCH', f'appStoreVersions/{vid}', {'data': {'type': 'appStoreVersions', 'id': vid, 'attributes': attrs}})
    else:
        vid = call('POST', 'appStoreVersions', {'data': {
            'type': 'appStoreVersions', 'attributes': {**attrs, 'platform': 'IOS'},
            'relationships': {'app': {'data': {'type': 'apps', 'id': aid}}}}})['data']['id']
    call('PATCH', f'appStoreVersions/{vid}/relationships/build', {'data': {'type': 'builds', 'id': build['id']}})

    notes = notes_for(cur_s, ver)
    for loc in call('GET', f'appStoreVersions/{vid}/appStoreVersionLocalizations')['data']:
        call('PATCH', f'appStoreVersionLocalizations/{loc["id"]}', {'data': {
            'type': 'appStoreVersionLocalizations', 'id': loc['id'], 'attributes': {'whatsNew': notes}}})
    print(f"What's new for {ver}:\n{notes}")

    open_subs = call('GET', f'reviewSubmissions?filter[app]={aid}&filter[platform]=IOS&filter[state]=READY_FOR_REVIEW')['data']
    sid = open_subs[0]['id'] if open_subs else call('POST', 'reviewSubmissions', {'data': {
        'type': 'reviewSubmissions', 'attributes': {'platform': 'IOS'},
        'relationships': {'app': {'data': {'type': 'apps', 'id': aid}}}}})['data']['id']
    call('POST', 'reviewSubmissionItems', {'data': {'type': 'reviewSubmissionItems', 'relationships': {
        'reviewSubmission': {'data': {'type': 'reviewSubmissions', 'id': sid}},
        'appStoreVersion': {'data': {'type': 'appStoreVersions', 'id': vid}}}}}, ok=(201, 409))
    # A new version copies the previous screenshots, which can still be processing for a few minutes.
    for attempt in range(10):
        try:
            call('PATCH', f'reviewSubmissions/{sid}', {'data': {
                'type': 'reviewSubmissions', 'id': sid, 'attributes': {'submitted': True}}})
            print(f'submitted iOS {ver} (build {build["attributes"]["version"]}) for review; it goes live when Apple approves it')
            return
        except RuntimeError as e:
            if attempt == 9:
                raise
            print(f'submit not accepted yet, retrying in 60 s: {e}')
            time.sleep(60)


if __name__ == '__main__':
    try:
        main()
    except Exception as e:  # noqa: BLE001
        print(f'::error::{e}')
        sys.exit(1)
