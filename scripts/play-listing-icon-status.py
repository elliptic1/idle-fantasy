#!/usr/bin/env python3
import json, os, sys, hashlib, io
import google.auth.transport.requests
from google.oauth2 import service_account
import requests

PKG = "com.tbse.idlefantasy"
MODE = os.environ.get("MODE", "report").strip()
ICON = "docs/brand/app-icon-sword/big-sword/concept-big-sword-play-512.png"
os.makedirs("out", exist_ok=True)
info = json.loads(os.environ["PLAY_SERVICE_ACCOUNT_JSON"])
creds = service_account.Credentials.from_service_account_info(info, scopes=["https://www.googleapis.com/auth/androidpublisher"])
creds.refresh(google.auth.transport.requests.Request())
H = {"Authorization": "Bearer " + creds.token}
ROOT = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/" + PKG
UP = "https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/" + PKG

def call(method, url, **kw):
    r = requests.request(method, url, headers={**H, **kw.pop("headers", {})}, timeout=120, **kw)
    try: body = r.json()
    except Exception: body = {"raw": r.text[:300]}
    return r.status_code, body

def show(label, st, body, limit=1500):
    print(f"{label}: {st} {json.dumps(body)[:limit]}")

def report(tag):
    print(f"===== REPORT {tag} =====")
    st, b = call("GET", ROOT + "/tracks")
    show("published tracks (read-only view)", st, b, 4000)
    for tr in ("production", "beta", "alpha", "internal"):
        st, b = call("GET", ROOT + f"/tracks/{tr}/releases")
        show(f"releases {tr}", st, b, 2000)
    st, edit = call("POST", ROOT + "/edits", json={})
    print("open edit:", st)
    if st != 200:
        print(json.dumps(edit)[:600]); return
    eid = edit["id"]
    try:
        st, tracks = call("GET", ROOT + f"/edits/{eid}/tracks")
        print("edit tracks:", st)
        for t in tracks.get("tracks", []):
            print("  track", t.get("track"), json.dumps(t.get("releases", []))[:800])
        st, ls = call("GET", ROOT + f"/edits/{eid}/listings")
        print("listings:", st, [l.get("language") for l in ls.get("listings", [])])
        for l in ls.get("listings", []):
            print("  listing", l.get("language"), "title=", repr(l.get("title")), "short=", repr((l.get("shortDescription") or "")[:90]), "fullLen=", len(l.get("fullDescription") or ""), "video=", l.get("video"))
        for lang in [l.get("language") for l in ls.get("listings", [])] or ["en-US"]:
            for typ in ("icon", "featureGraphic", "phoneScreenshots", "sevenInchScreenshots", "tenInchScreenshots", "tvBanner"):
                st, im = call("GET", ROOT + f"/edits/{eid}/listings/{lang}/{typ}")
                imgs = im.get("images", []) if st == 200 else []
                print(f"  images {lang}/{typ}: {st} count={len(imgs)}", [i.get("id") for i in imgs][:12])
                if typ == "icon":
                    for n, i in enumerate(imgs):
                        u = i.get("url")
                        if not u: continue
                        rr = requests.get(u + "=s0", timeout=60)
                        fn = f"out/icon-{tag}-{lang}-{n}.png"
                        open(fn, "wb").write(rr.content)
                        try:
                            from PIL import Image
                            pim = Image.open(io.BytesIO(rr.content)); desc = f"{pim.size} {pim.mode}"
                        except Exception as e: desc = "unreadable"
                        print(f"    icon sha256={hashlib.sha256(rr.content).hexdigest()} bytes={len(rr.content)} {desc} saved={fn} sha1={i.get('sha1')} sha256api={i.get('sha256')}")
        st, iap = call("GET", ROOT + "/oneTimeProducts")
        if st == 200:
            prods = iap.get("oneTimeProducts", [])
            print("oneTimeProducts:", st, len(prods), [(p.get("productId"), [ (o.get("state")) for o in p.get("purchaseOptions", [])]) for p in prods])
        else:
            show("oneTimeProducts", st, iap, 300)
            st, iap = call("GET", ROOT + "/inappproducts")
            if st == 200:
                print("inappproducts:", st, [(p.get("sku"), p.get("status")) for p in iap.get("inappproduct", [])])
            else:
                show("inappproducts", st, iap, 300)
        st, d = call("GET", ROOT + f"/edits/{eid}/details")
        show("details", st, d, 500)
        st, ca = call("GET", ROOT + f"/edits/{eid}/countryAvailability/production")
        if st == 200:
            print("countryAvailability production:", st, "syncWithProduction=", ca.get("syncWithProduction"), "restOfWorld=", ca.get("restOfWorld"), "countries=", len(ca.get("countries", [])))
        else:
            show("countryAvailability production", st, ca, 300)
    finally:
        st, _ = call("DELETE", ROOT + "/edits/" + eid)
        print("edit deleted:", st)

print("mode:", MODE)
print("local new icon sha256:", hashlib.sha256(open(ICON, "rb").read()).hexdigest())
report("before")

if MODE == "upload-icon":
    print("===== UPLOAD ICON =====")
    st, edit = call("POST", ROOT + "/edits", json={})
    print("open edit:", st)
    if st != 200:
        print(json.dumps(edit)[:600]); sys.exit(1)
    eid = edit["id"]
    committed = False
    try:
        st, before = call("GET", ROOT + f"/edits/{eid}/listings/en-US")
        st2, imgs_before = call("GET", ROOT + f"/edits/{eid}/listings/en-US/phoneScreenshots")
        data = open(ICON, "rb").read()
        st, up = call("POST", UP + f"/edits/{eid}/listings/en-US/icon?uploadType=media", data=data, headers={"Content-Type": "image/png"})
        show("upload icon", st, up, 600)
        if st != 200:
            sys.exit(1)
        st, after = call("GET", ROOT + f"/edits/{eid}/listings/en-US")
        same_text = all(before.get(k) == after.get(k) for k in ("title", "shortDescription", "fullDescription", "video"))
        print("listing text unchanged in edit:", same_text)
        st3, imgs_after = call("GET", ROOT + f"/edits/{eid}/listings/en-US/phoneScreenshots")
        print("phone screenshots unchanged in edit:", [i.get("id") for i in imgs_before.get("images", [])] == [i.get("id") for i in imgs_after.get("images", [])])
        if not same_text:
            print("ABORT: listing text changed unexpectedly; not committing"); sys.exit(1)
        st, v = call("POST", ROOT + f"/edits/{eid}:validate")
        show("validate", st, v, 600)
        st, c = call("POST", ROOT + f"/edits/{eid}:commit?changesInReviewBehavior=ERROR_IF_IN_REVIEW")
        show("commit (ERROR_IF_IN_REVIEW, never cancels a review)", st, c, 1500)
        committed = st == 200
    finally:
        if not committed:
            st, _ = call("DELETE", ROOT + "/edits/" + eid)
            print("edit deleted (not committed):", st)
    report("after")
