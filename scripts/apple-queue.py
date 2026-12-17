#!/usr/bin/env python3
"""The App Store queue: iOS updates collect and go to Apple at most once a day, as one batch (Todd 2026-12-16).

  python3 scripts/apple-queue.py [--dry-run]     # hourly, from release.yml's sync job

Every push to main still builds iOS and uploads the build to App Store Connect (release.yml, job "ios"), so the
queue is simply the uploaded builds newer than the version iPhone players have. Google Play gets each version
right away; only the App Store waits.

It sends the newest uploaded build for review when all of these hold:
  - a build newer than what's live is uploaded and processed (the batch: its What's new lists every change
    since the live version);
  - the last batch was approved: nothing is waiting for review, in review or waiting to be released. If Apple
    rejected it, the queue waits for a newer build (the fix) and sends that as the next batch;
  - the daily send time (SEND_AT, New York) has passed since the last batch was sent. So a batch goes out once
    a day at SEND_AT, or, when Apple was still reviewing the last one then, as soon as a check sees it approved.
  - no Release run is building right now (its build would join the batch a few minutes later).
Otherwise the builds keep collecting and the check runs again next hour.
Env: ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8, GH_TOKEN (optional). Needs pyjwt, cryptography, requests.
"""
import argparse, importlib.util, json, os, subprocess
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

spec = importlib.util.spec_from_file_location('submit', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'store-submit.py'))
sub = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sub)

SEND_AT = 20                      # 8 pm New York: the day's changes are in
TZ = ZoneInfo('America/New_York')
REJECTED = {'REJECTED', 'METADATA_REJECTED', 'INVALID_BINARY'}


def last_send_time(now):
    """The most recent daily send time at or before `now`."""
    t = now.astimezone(TZ).replace(hour=SEND_AT, minute=0, second=0, microsecond=0)
    return t if t <= now else t - timedelta(days=1)


def release_running():
    try:
        runs = json.loads(subprocess.run(['gh', 'run', 'list', '--workflow', 'release.yml', '--branch', 'main', '--limit', '10',
                                          '--json', 'event,status'], capture_output=True, text=True, check=True).stdout)
    except (OSError, subprocess.CalledProcessError, ValueError):
        return False
    return any(r['event'] != 'schedule' and r['status'] != 'completed' for r in runs)


def main_release_succeeded(ver):
    """True if v<ver>'s release.yml run on main succeeded (so we never pick a develop build)."""
    try:
        sha = subprocess.run(['git', 'rev-list', '-n1', f'v{ver}'], capture_output=True, text=True, check=True).stdout.strip()
        runs = json.loads(subprocess.run(['gh', 'run', 'list', '--workflow', 'release.yml', '--branch', 'main',
                                          '--commit', sha, '--limit', '10', '--json', 'event,status,conclusion'],
                                         capture_output=True, text=True, check=True).stdout)
    except (OSError, subprocess.CalledProcessError, ValueError):
        return True
    return any(r['event'] != 'schedule' and r['status'] == 'completed' and r['conclusion'] == 'success' for r in runs)


def decide(now=None):
    """Returns (version to send or None, reason)."""
    now = now or datetime.now(timezone.utc)
    aid = sub.app_id()
    versions = sub.ios_versions(aid)
    live = max((v['attributes']['versionString'] for v in versions if sub.st(v) in sub.LIVE), key=sub.vt, default='0.0.0')

    flight = [v for v in versions if sub.st(v) in sub.IN_FLIGHT]
    if flight:
        v = flight[0]
        return None, f'iOS {v["attributes"]["versionString"]} is {sub.st(v)}: waiting for Apple to approve it'
    # A rejected batch holds the queue until a newer change (the fix) is built; that one goes out as the next batch.
    rejected = [v for v in versions if sub.st(v) in REJECTED and sub.vt(v['attributes']['versionString']) > sub.vt(live)]
    floor = max((v['attributes']['versionString'] for v in rejected), key=sub.vt, default=live)

    tags = subprocess.run(['git', 'tag', '-l', 'v*'], capture_output=True, text=True).stdout.split()
    queued = sorted((t[1:] for t in tags if t.count('.') == 2 and t[1:].replace('.', '').isdigit()
                     and sub.vt(t[1:]) > sub.vt(floor)), key=sub.vt, reverse=True)
    if rejected and not queued:
        return None, f'::warning::Apple rejected iOS {floor}: holding the queue until a fix is merged (see App Store Connect)'
    pick = None
    for ver in queued:
        if not main_release_succeeded(ver):
            continue
        min_build = sub.tag_build_code(ver)
        builds = sub.call(
            'GET', f'builds?filter[app]={aid}&sort=-uploadedDate&limit=20&filter[preReleaseVersion.version]={ver}')['data']
        states = [b['attributes']['processingState'] for b in builds
                  if min_build is None or (b['attributes'].get('version', '').isdigit() and int(b['attributes']['version']) >= min_build)]
        if 'VALID' in states:
            pick = ver
            break
        if 'PROCESSING' in states:
            return None, f'iOS build {ver} is still processing'
    if not pick:
        return None, f'nothing queued: iPhone players have {live}'

    sent = [s['attributes'].get('submittedDate') for s in
            sub.call('GET', f'reviewSubmissions?filter[app]={aid}&filter[platform]=IOS&limit=20')['data']]
    sent = max((datetime.fromisoformat(d.replace('Z', '+00:00')) for d in sent if d), default=None)
    slot = last_send_time(now)
    if sent and sent >= slot:
        nxt = slot + timedelta(days=1)
        return None, f'{pick} queued (live {live}); last batch sent {sent.astimezone(TZ):%b %d %H:%M}, next send {nxt:%b %d %H:%M} New York'
    if release_running():
        return None, f'{pick} queued, but a Release run is building: sending next hour so its build joins the batch'
    return pick, f'sending {pick} (everything since {live}) to App Store review'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--dry-run', action='store_true')
    a = ap.parse_args()
    ver, why = decide()
    print(why)
    with open(os.environ.get('GITHUB_STEP_SUMMARY', os.devnull), 'a') as f:
        f.write(f'\n**App Store queue:** {why.removeprefix("::warning::")}\n')
    if ver and not a.dry_run:
        try:
            sid = sub.ios_prepare(ver, min_build=sub.tag_build_code(ver))
        except sub.NotNow as e:
            print(f'not sent, trying again next hour: {e}')
            return
        if sid:
            sub.ios_send(sid, ver)


if __name__ == '__main__':
    assert last_send_time(datetime(2026, 12, 16, 15, tzinfo=TZ)) == datetime(2026, 12, 15, SEND_AT, tzinfo=TZ)
    assert last_send_time(datetime(2026, 12, 16, 21, tzinfo=TZ)) == datetime(2026, 12, 16, SEND_AT, tzinfo=TZ)
    main()
