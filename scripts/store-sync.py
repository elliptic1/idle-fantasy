#!/usr/bin/env python3
"""Hourly (release.yml): make sure the canonical version (the newest vX.Y.Z tag) was submitted to both stores.

  python3 scripts/store-sync.py

Both stores get a version in one step of its own Release run (scripts/store-submit.py), never one store
alone. If that run failed (a build broke, or Apple couldn't take a submission while it reviews another
version), this re-runs its failed jobs: same version, same build number, both stores submitted together
again. At most MAX_ATTEMPTS runs (about a day of hourly tries), then the run stays red for a person, and the
next merge brings a new canonical version anyway.
Writes a canonical / Play / App Store table to the job summary.
Env: GH_TOKEN, PLAY_SERVICE_ACCOUNT_JSON, ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8.
"""
import importlib.util, json, os, subprocess, sys

spec = importlib.util.spec_from_file_location('submit', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'store-submit.py'))
sub = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sub)
MAX_ATTEMPTS = 24


def sh(*a):
    return subprocess.run(a, capture_output=True, text=True, check=True).stdout.strip()


def main():
    tags = [t[1:] for t in sh('git', 'tag', '-l', 'v*').split() if t.count('.') == 2 and t[1:].replace('.', '').isdigit()]
    v = max(tags, key=sub.vt)
    play = max(sub.play_production_versions() or ['-'], key=lambda x: sub.vt(x) if x != '-' else (0,))
    ios = [x for x in sub.ios_versions(sub.app_id()) if sub.st(x) in sub.IN_FLIGHT | sub.LIVE]
    ios_s = ', '.join(f'{x["attributes"]["versionString"]} ({sub.st(x)})' for x in ios[:2]) or '-'

    sha = sh('git', 'rev-list', '-n1', f'v{v}')
    runs = [r for r in json.loads(sh('gh', 'run', 'list', '--workflow', 'release.yml', '--commit', sha, '--limit', '20',
                                     '--json', 'databaseId,event,status,conclusion,attempt')) if r['event'] != 'schedule']
    run = runs[0] if runs else None
    state = 'no Release run found' if not run else f'run {run["databaseId"]} {run["status"]} {run["conclusion"] or ""} (attempt {run["attempt"]})'
    print(f'canonical {v} | {state} | Play production {play} | App Store {ios_s}')

    stuck = False
    if run and run['status'] == 'completed' and run['conclusion'] != 'success':
        if run['attempt'] < MAX_ATTEMPTS:
            print(f'{v} was not submitted to both stores: re-running the failed jobs of run {run["databaseId"]}')
            sh('gh', 'run', 'rerun', str(run['databaseId']), '--failed')
        else:
            stuck = True
    with open(os.environ.get('GITHUB_STEP_SUMMARY', os.devnull), 'a') as f:
        f.write('| canonical | Release run | Google Play production | App Store |\n|---|---|---|---|\n'
                f'| **{v}** | {state} | {play} | {ios_s} |\n')
        if stuck:
            f.write(f'\n**{v} was not submitted after {MAX_ATTEMPTS} attempts.** Check the run, or merge a fix.\n')
    if stuck:
        print(f'::error::{v} not submitted to both stores after {MAX_ATTEMPTS} attempts')
        sys.exit(1)


if __name__ == '__main__':
    main()
