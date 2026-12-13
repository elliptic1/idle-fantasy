#!/usr/bin/env python3
"""Read-only Play report for the CI log: which releases the internal/other tracks hold and which
versionCodes are uploaded. Opens a Play edit, reads, and deletes it (never commits). Prints no secrets."""
import json, os, sys
import google.auth.transport.requests
from google.oauth2 import service_account
import requests

PKG = os.environ.get("PKG", "com.tbse.idlefantasy")

# Batched builds (2026-12-13): the workflow passes the batch's commit list (git log --format='%h %s').
_batch = os.environ.get("BATCH_COMMITS_FILE")
if _batch and os.path.exists(_batch):
    with open(_batch, encoding="utf-8") as fh:
        _lines = [l.rstrip("\n") for l in fh if l.strip()]
    print("batch commits (%d, newest first):" % len(_lines))
    for l in _lines:
        print("  " + l)
info = json.loads(os.environ["PLAY_SERVICE_ACCOUNT_JSON"])
creds = service_account.Credentials.from_service_account_info(info, scopes=["https://www.googleapis.com/auth/androidpublisher"])
creds.refresh(google.auth.transport.requests.Request())
H = {"Authorization": "Bearer " + creds.token}
B = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/" + PKG

def call(method, path, **kw):
    r = requests.request(method, B + path, headers=H, timeout=60, **kw)
    try: body = r.json()
    except Exception: body = {"raw": r.text[:300]}
    return r.status_code, body

st, edit = call("POST", "/edits", json={})
print("open edit:", st)
if st != 200:
    print(json.dumps(edit)[:600]); sys.exit(0)
eid = edit["id"]
try:
    st, tracks = call("GET", "/edits/%s/tracks" % eid)
    print("tracks:", st)
    for t in tracks.get("tracks", []):
        print("track", t.get("track"))
        for r in t.get("releases", []):
            print("  release name=%r status=%s versionCodes=%s userFraction=%s" % (r.get("name"), r.get("status"), r.get("versionCodes"), r.get("userFraction")))
            notes = r.get("releaseNotes") or []
            if not notes:
                print("    releaseNotes: (none)")
            for n in notes:
                print("    releaseNotes %s: %s" % (n.get("language"), json.dumps(n.get("text", ""), ensure_ascii=False)))
    st, b = call("GET", "/edits/%s/bundles" % eid)
    print("uploaded bundles:", st, sorted(int(x["versionCode"]) for x in b.get("bundles", [])) if st == 200 else b)
    for tr in ("internal", "alpha", "beta"):
        st, tt = call("GET", "/edits/%s/testers/%s" % (eid, tr))
        print("testers", tr, st, {k: v for k, v in tt.items()} if st == 200 else json.dumps(tt)[:200])
    st, d = call("GET", "/edits/%s/details" % eid)
    print("details:", st, json.dumps(d)[:300])
finally:
    st, _ = call("DELETE", "/edits/" + eid)
    print("edit deleted:", st)
