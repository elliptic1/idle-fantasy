#!/usr/bin/env python3
"""Hourly (release.yml): bring both stores to the canonical version, the newest vX.Y.Z tag.

  python3 scripts/store-sync.py

- Reads the canonical version from the tags, the newest release on Google Play's production track, and the
  newest App Store version (live or in review) plus whether the canonical iOS build is uploaded.
- A store behind the canonical version is moved to exactly that version, never to another number:
  - its job in the canonical version's Release run failed: "re-run failed jobs" (same version, same build
    number). At most 3 attempts, then it waits for a person or the next merge.
  - iOS build uploaded: scripts/asc-release.py --version <canonical> submits it once Apple has nothing
    else in review.
- Writes a canonical / Play / App Store table to the job summary. Exits 1 (a red run) when a store has
  failed to get the canonical version after every retry.
Env: PLAY_SERVICE_ACCOUNT_JSON, ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8, GH_TOKEN, GITHUB_REPOSITORY.
"""
import importlib.util, json, os, subprocess, sys

import google.auth.transport.requests
import requests
from google.oauth2 import service_account

here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('asc', os.path.join(here, 'asc-release.py'))
asc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(asc)
vt = asc.vt
MAX_ATTEMPTS = 3


def sh(*a):
    return subprocess.run(a, capture_output=True, text=True, check=True).stdout.strip()


def canonical():
    tags = [t[1:] for t in sh('git', 'tag', '-l', 'v*').split() if t[1:].replace('.', '').isdigit() and t.count('.') == 2]
    return max(tags, key=vt)


def play_version():
    """Newest version name on the production track (any release status), or '0.0.0'."""
    info = json.loads(os.environ['PLAY_SERVICE_ACCOUNT_JSON'])
    creds = service_account.Credentials.from_service_account_info(info, scopes=['https://www.googleapis.com/auth/androidpublisher'])
    creds.refresh(google.auth.transport.requests.Request())
    h = {'Authorization': 'Bearer ' + creds.token}
    base = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.tbse.idlefantasy/edits'
    eid = requests.post(base, headers=h, json={}, timeout=60).json()['id']
    try:
        rel = requests.get(f'{base}/{eid}/tracks/production', headers=h, timeout=60).json().get('releases', [])
    finally:
        requests.delete(f'{base}/{eid}', headers=h, timeout=60)
    names = [r.get('name', '') for r in rel if r.get('name', '').replace('.', '').isdigit() and r['name'].count('.') == 2]
    return max(names, key=vt) if names else '0.0.0'


def ios_state(version):
    """(newest live-or-in-review version, its state, canonical build uploaded and processed?)."""
    aid = asc.call('GET', f'apps?filter[bundleId]={asc.BUNDLE}')['data'][0]['id']
    vs = asc.call('GET', f'apps/{aid}/appStoreVersions?filter[platform]=IOS&limit=50')['data']
    shown = [v for v in vs if v['attributes']['appStoreState'] in asc.LIVE | asc.IN_FLIGHT]
    top = max(shown, key=lambda v: vt(v['attributes']['versionString'])) if shown else None
    build, _ = asc.find_build(aid, version, wait=False)
    return (top['attributes']['versionString'] if top else '0.0.0',
            top['attributes']['appStoreState'] if top else '-', build is not None)


def release_run(version):
    """The Release run that cut v<version> (its head commit is the tag's commit)."""
    sha = sh('git', 'rev-list', '-n1', f'v{version}')
    runs = json.loads(sh('gh', 'run', 'list', '--workflow', 'release.yml', '--commit', sha, '--limit', '20',
                         '--json', 'databaseId,event,status,conclusion,attempt'))
    runs = [r for r in runs if r['event'] != 'schedule']
    return runs[0] if runs else None


def job_failed(run, name):
    jobs = json.loads(sh('gh', 'run', 'view', str(run['databaseId']), '--json', 'jobs'))['jobs']
    return any(j['name'] == name and j['conclusion'] in ('failure', 'cancelled', 'timed_out') for j in jobs)


def main():
    v = canonical()
    play = play_version()
    ios_top, ios_st, ios_built = ios_state(v)
    print(f'canonical {v} | Play production {play} | App Store {ios_top} ({ios_st}), build {v} uploaded: {ios_built}')

    run = release_run(v)
    behind = [n for n, ok in (('android', vt(play) >= vt(v)), ('ios', ios_built or vt(ios_top) >= vt(v))) if not ok]
    stuck = []
    if behind and run and run['status'] == 'completed':
        failed = [n for n in behind if job_failed(run, n)]
        if failed and run['attempt'] < MAX_ATTEMPTS:
            print(f'{", ".join(failed)} failed for {v}: re-running failed jobs of run {run["databaseId"]} (attempt {run["attempt"] + 1})')
            sh('gh', 'run', 'rerun', str(run['databaseId']), '--failed')
        elif failed:
            stuck = failed
    elif behind and not run:
        stuck = behind

    if ios_built and vt(ios_top) < vt(v):
        asc.sys.argv = ['asc-release.py', '--version', v, '--no-wait']
        asc.main()

    with open(os.environ.get('GITHUB_STEP_SUMMARY', os.devnull), 'a') as f:
        f.write('| canonical | Google Play production | App Store (live or in review) |\n|---|---|---|\n'
                f'| **{v}** | {play} | {ios_top} ({ios_st}) |\n')
        if stuck:
            f.write(f'\n**{", ".join(stuck)} could not get {v} after {MAX_ATTEMPTS} attempts.** Fix it and re-run, or merge a fix '
                    '(the next version then goes to both stores).\n')
    if stuck:
        print(f'::error::{", ".join(stuck)} stuck below canonical {v}')
        sys.exit(1)


if __name__ == '__main__':
    main()
