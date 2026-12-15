#!/usr/bin/env python3
"""Replace the Play store listing's en-US phone screenshots with play-assets/screenshots/*.png (sorted).
Run by .github/workflows/play-listing.yml (PLAY_SERVICE_ACCOUNT_JSON). Opens an edit, swaps the images, commits.
DRY_RUN=1 uploads into the edit and then deletes it (nothing changes on Play)."""
import glob, json, os, sys
import google.auth.transport.requests
from google.oauth2 import service_account
import requests

PKG = os.environ.get("PKG", "com.tbse.idlefantasy")
LANG = os.environ.get("LANG_CODE", "en-US")
shots = sorted(glob.glob(os.environ.get("SHOTS", "play-assets/screenshots/*.png")))
if not 2 <= len(shots) <= 8:
    sys.exit("need 2-8 screenshots, found %d" % len(shots))
creds = service_account.Credentials.from_service_account_info(
    json.loads(os.environ["PLAY_SERVICE_ACCOUNT_JSON"]), scopes=["https://www.googleapis.com/auth/androidpublisher"])
creds.refresh(google.auth.transport.requests.Request())
H = {"Authorization": "Bearer " + creds.token}
B = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/" + PKG
U = "https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/" + PKG

def ok(r):
    if not r.ok: sys.exit("%s %s: %s" % (r.request.method, r.status_code, r.text[:500]))
    return r.json() if r.text else {}

eid = ok(requests.post(B + "/edits", headers=H, json={}))["id"]
img = "/edits/%s/listings/%s/phoneScreenshots" % (eid, LANG)
try:
    print("before:", len(ok(requests.get(B + img, headers=H)).get("images", [])), "phone screenshots")
    ok(requests.delete(B + img, headers=H))
    for f in shots:
        with open(f, "rb") as fh:
            ok(requests.post(U + img + "?uploadType=media", headers={**H, "Content-Type": "image/png"}, data=fh.read()))
        print("uploaded", f)
    print("after:", len(ok(requests.get(B + img, headers=H)).get("images", [])), "phone screenshots")
    if os.environ.get("DRY_RUN"):
        requests.delete(B + "/edits/" + eid, headers=H); print("dry run: edit discarded")
    else:
        ok(requests.post(B + "/edits/%s:commit" % eid, headers=H)); print("committed edit", eid)
except BaseException:
    requests.delete(B + "/edits/" + eid, headers=H)
    raise
