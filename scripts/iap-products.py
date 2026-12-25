#!/usr/bin/env python3
"""The in-app products each store has for Idle Fantasy: report them, or bring them in line with PRODUCTS below.

  python3 scripts/iap-products.py report          read only
  python3 scripts/iap-products.py sync --dry-run  say what sync would do, change nothing
  python3 scripts/iap-products.py sync            do it (safe to run again: finished steps are skipped)

sync:
  Google Play     sets each product's en-US title and description to the ones below (store titles carry no
                  amounts, so a pack's size can change without a store edit), and creates a missing product as a
                  copy of an existing gem pack at the new USD price (regional prices converted by Play), then
                  activates it.
  App Store       creates a missing product (name, description, USD price, all territories, the App Review
                  screenshot of an approved gem pack) and submits it for review. Only gem packs are created.
                  Products that exist are left alone: their approved names already match, and an edit would
                  send them back to review. One left ready to submit by an earlier run is submitted.

Prints no secrets. Env: PLAY_SERVICE_ACCOUNT_JSON, ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8.
Needs pyjwt, cryptography, requests, google-auth. Sizes and prices are src/iap/catalog.ts.
"""
import copy, hashlib, json, os, sys, time

import jwt, requests

PKG = 'com.tbse.idlefantasy'
ASC = 'https://api.appstoreconnect.apple.com/'
PLAY = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/' + PKG
SHOP = 'The shop in the game shows the exact amount for your party.'
# id suffix: (name, description, USD price). The name is the one the game shows (src/iap/catalog.ts).
# The App Store allows 55 characters of description: it gets the first sentence.
PRODUCTS = {
    'gold.sack': ('Gold Sack', 'A sack of gold: hours of your party\'s gold income. ' + SHOP, '0.99'),
    'gold.chest': ('Gold Chest', 'A chest of gold: hours of your party\'s gold income. ' + SHOP, '2.99'),
    'gold.vault': ('Gold Vault', 'A vault of gold: a day of your party\'s gold income. ' + SHOP, '4.99'),
    'xp.scroll': ('XP Scroll', 'An XP scroll to level up your heroes. ' + SHOP, '0.99'),
    'xp.tome': ('XP Tome', 'An XP tome to level up your heroes. ' + SHOP, '2.99'),
    'xp.grimoire': ('XP Grimoire', 'An XP grimoire to level up your heroes. ' + SHOP, '4.99'),
    'timeskip.4h': ('Hero Pack', 'XP, gold and a gear item for your party. ' + SHOP, '2.99'),
    'bundle.starter': ('Starter Bundle', 'One time only: XP, gold and a gear item to start your adventure. ' + SHOP, '4.99'),
    'gems.80': ('Pouch of Gems', 'A pouch of Purple Gems. The shop in the game shows how many.', '0.99'),
    'gems.450': ('Bag of Gems', 'A bag of Purple Gems. The shop in the game shows how many.', '4.99'),
    'gems.1000': ('Chest of Gems', 'A chest of Purple Gems. The shop in the game shows how many.', '9.99'),
    'gems.2200': ('Hoard of Gems', 'A hoard of Purple Gems. The shop in the game shows how many.', '19.99'),
    'gems.6500': ('Trove of Gems', 'A trove of Purple Gems. The shop in the game shows how many.', '49.99'),
    'gems.14000': ('Mountain of Gems', 'A mountain of Purple Gems. The shop in the game shows how many.', '99.99'),
}
# A new product is made like this one (tax settings, purchase option, review screenshot).
TEMPLATE = 'gems.2200'
full = lambda k: f'{PKG}.{k}'


# ---------- Google Play ----------

def play_session():
    from google.auth.transport.requests import AuthorizedSession
    from google.oauth2 import service_account
    creds = service_account.Credentials.from_service_account_info(
        json.loads(os.environ['PLAY_SERVICE_ACCOUNT_JSON']), scopes=['https://www.googleapis.com/auth/androidpublisher'])
    return AuthorizedSession(creds)


def play_call(s, method, path, ok=(200,), **kw):
    r = s.request(method, PLAY + path, timeout=120, **kw)
    if r.status_code not in ok:
        raise RuntimeError(f'{method} {path}: {r.status_code} {r.text[:1500]}')
    return r.json() if r.content else {}


def play_products(s):
    out, token = {}, None
    while True:
        page = play_call(s, 'GET', '/oneTimeProducts', params={'pageToken': token} if token else None)
        for p in page.get('oneTimeProducts', []):
            out[p['productId']] = p
        token = page.get('nextPageToken')
        if not token:
            return out


def listing(p):
    return next((l for l in p.get('listings', []) if l.get('languageCode') == 'en-US'), {})


def state(p):
    return ','.join(f"{o.get('purchaseOptionId')}:{o.get('state')}" for o in p.get('purchaseOptions', []))


def activate(s, p):
    """Activate the purchase options of a product that were never live (DRAFT). An INACTIVE one was switched off by hand: left alone."""
    draft = [o['purchaseOptionId'] for o in p.get('purchaseOptions', []) if o.get('state') == 'DRAFT']
    if not draft:
        return
    pid = p['productId']
    act = play_call(s, 'POST', f'/oneTimeProducts/{pid}/purchaseOptions:batchUpdateStates',
                    json={'requests': [{'activatePurchaseOptionRequest': {'packageName': PKG, 'productId': pid, 'purchaseOptionId': o}} for o in draft]})
    print('    activated: ' + ', '.join(state(x) for x in act.get('oneTimeProducts', [])))


def usd(p):
    for o in p.get('purchaseOptions', []):
        for c in o.get('regionalPricingAndAvailabilityConfigs', []):
            if c.get('regionCode') == 'US':
                m = c.get('price', {})
                return f"{int(m.get('units', 0)) + m.get('nanos', 0) / 1e9:.2f}"
    return None


def money(price, currency='USD'):
    units, cents = price.split('.')
    return {'currencyCode': currency, 'units': units, 'nanos': int(cents) * 10_000_000}


def report_play():
    print('== Google Play ==')
    for pid, p in sorted(play_products(play_session()).items()):
        l = listing(p)
        print(f"  {pid} | {state(p)} | {l.get('title')!r} | {l.get('description')!r} | US ${usd(p)} | regions version {p.get('regionsVersion')} | "
              f"{len(p['purchaseOptions'][0].get('regionalPricingAndAvailabilityConfigs', []))} regions | new regions {p['purchaseOptions'][0].get('newRegionsConfig')} | tax {json.dumps(p.get('taxAndComplianceSettings'))[:200]}")


def sync_play(dry):
    print('== Google Play ==')
    s = play_session()
    have = play_products(s)
    template = have[full(TEMPLATE)]
    version = (template.get('regionsVersion') or {}).get('version')
    for key, (name, desc, price) in PRODUCTS.items():
        pid = full(key)
        p = have.get(pid)
        if p:
            l = listing(p)
            if usd(p) != price:
                print(f'  {pid}: US price is ${usd(p)}, expected ${price}: left alone, check it by hand')
            if any(o.get('state') == 'DRAFT' for o in p.get('purchaseOptions', [])):
                print(f'  {pid}: created but never activated ({state(p)})')
                if not dry:
                    activate(s, p)
            if (l.get('title'), l.get('description')) == (name, desc):
                print(f'  {pid}: ok')
                continue
            print(f"  {pid}: listing {l.get('title')!r} -> {name!r}")
            if dry:
                continue
            listings = [dict(x, title=name, description=desc) if x.get('languageCode') == 'en-US' else x for x in p['listings']]
            play_call(s, 'PATCH', f'/onetimeproducts/{pid}', params={'updateMask': 'listings', 'regionsVersion.version': version},
                      json={'packageName': PKG, 'productId': pid, 'listings': listings})
            continue
        # New: the template's shape at this price, converted to every region by Play.
        conv = play_call(s, 'POST', '/pricing:convertRegionPrices', json={'price': money(price)})
        version = (conv.get('regionVersion') or {}).get('version') or version
        regional = conv['convertedRegionPrices']
        body = copy.deepcopy(template)
        body.pop('regionsVersion', None)
        body.update(productId=pid, listings=[{'languageCode': 'en-US', 'title': name, 'description': desc}])
        opt = body['purchaseOptions'][0]
        opt.pop('state', None)
        configs = []
        for c in opt.get('regionalPricingAndAvailabilityConfigs', []):
            r = regional.get(c['regionCode'])
            if r:
                configs.append({'regionCode': c['regionCode'], 'price': r['price'], 'availability': c.get('availability', 'AVAILABLE')})
        opt['regionalPricingAndAvailabilityConfigs'] = configs
        other = conv.get('convertedOtherRegionsPrice') or {}
        if opt.get('newRegionsConfig') and other:
            opt['newRegionsConfig'] = dict(opt['newRegionsConfig'], usdPrice=other['usdPrice'], eurPrice=other['eurPrice'])
        body['purchaseOptions'] = [opt]
        us = next(c for c in configs if c['regionCode'] == 'US')['price']
        print(f"  {pid}: create {name!r} at US {us.get('units')}.{us.get('nanos', 0) // 10_000_000:02d} {us.get('currencyCode')}, {len(configs)} regions, regions version {version}")
        if dry:
            continue
        made = play_call(s, 'PATCH', f'/onetimeproducts/{pid}', params={'updateMask': 'listings,purchaseOptions,taxAndComplianceSettings', 'regionsVersion.version': version, 'allowMissing': 'true'}, json=body)
        print(f'    created: {state(made)}')
        activate(s, made)


# ---------- App Store Connect ----------

def asc_headers():
    now = int(time.time())
    tok = jwt.encode({'iss': os.environ['ASC_ISSUER_ID'], 'iat': now, 'exp': now + 1100, 'aud': 'appstoreconnect-v1'},
                     os.environ['ASC_KEY_P8'], algorithm='ES256', headers={'kid': os.environ['ASC_KEY_ID']})
    return {'Authorization': 'Bearer ' + tok, 'Content-Type': 'application/json'}


SOFT_FAILURES = []


def asc(method, path, body=None, params=None, ok=(200, 201, 204), soft=False):
    r = requests.request(method, ASC + path, headers=asc_headers(), json=body, params=params, timeout=120)
    if r.status_code not in ok:
        if soft:
            if method == 'GET' and r.status_code == 404:   # a lookup of something not set yet
                return None
            SOFT_FAILURES.append(f'{method} {path}')
            print(f'    {method} {path}: {r.status_code} {r.text[:700]}')
            return None
        raise RuntimeError(f'{method} {path}: {r.status_code} {r.text[:1500]}')
    return r.json() if r.content else {}


def asc_iaps():
    app = asc('GET', 'v1/apps', params={'filter[bundleId]': PKG})['data'][0]['id']
    return app, {p['attributes']['productId']: p for p in asc('GET', f'v1/apps/{app}/inAppPurchasesV2', params={'limit': 200})['data']}


def asc_price(iap):
    sched = asc('GET', f'v2/inAppPurchases/{iap}/iapPriceSchedule', params={'include': 'manualPrices,baseTerritory'}, soft=True)
    if not sched:
        return None
    prices = asc('GET', f"v1/inAppPurchasePriceSchedules/{sched['data']['id']}/manualPrices", params={'include': 'inAppPurchasePricePoint,territory', 'limit': 50}, soft=True)
    pts = [i['attributes'].get('customerPrice') for i in (prices or {}).get('included', []) if i['type'] == 'inAppPurchasePricePoints']
    return pts[0] if pts else None


def report_asc():
    print('== App Store Connect ==')
    _, iaps = asc_iaps()
    for pid, p in sorted(iaps.items()):
        a = p['attributes']
        print(f"  {pid} | {a.get('state')} | {a.get('inAppPurchaseType')} | ref name {a.get('name')!r} | USD {asc_price(p['id'])}")
        for l in (asc('GET', f"v2/inAppPurchases/{p['id']}/inAppPurchaseLocalizations", soft=True) or {}).get('data', []):
            la = l['attributes']
            print(f"      {la.get('locale')}: {la.get('name')!r} | {la.get('description')!r} | {la.get('state')}")
        shot = asc('GET', f"v2/inAppPurchases/{p['id']}/appStoreReviewScreenshot", soft=True)
        sa = ((shot or {}).get('data') or {}).get('attributes') or {}
        print(f"      review screenshot: {sa.get('fileName')} {sa.get('fileSize')} bytes {(sa.get('imageAsset') or {}).get('width')}x{(sa.get('imageAsset') or {}).get('height')} {(sa.get('assetDeliveryState') or {}).get('state')}")


def review_screenshot(iap):
    """The App Review screenshot of an existing product, as PNG bytes."""
    a = asc('GET', f'v2/inAppPurchases/{iap}/appStoreReviewScreenshot')['data']['attributes']
    img = a['imageAsset']
    url = img['templateUrl'].replace('{w}', str(img['width'])).replace('{h}', str(img['height'])).replace('{f}', 'png')
    r = requests.get(url, timeout=120)
    r.raise_for_status()
    return r.content


def sync_asc(dry):
    print('== App Store Connect ==')
    app, iaps = asc_iaps()
    ref = lambda i: {'data': {'type': 'inAppPurchases', 'id': i}}
    territories = None
    for key, (name, desc, price) in PRODUCTS.items():
        pid = full(key)
        p = iaps.get(pid)
        st = p['attributes'].get('state') if p else None
        if st and st not in ('MISSING_METADATA', 'READY_TO_SUBMIT'):
            print(f'  {pid}: {st}')
            continue
        if not p and not key.startswith('gems.'):
            # Only gem packs are made here (a consumable with the gem packs' review note and screenshot).
            print(f'  {pid}: missing. Create it by hand in App Store Connect.')
            SOFT_FAILURES.append(pid)
            continue
        print(f"  {pid}: {'create' if not p else 'finish (' + st + ')'} {name!r} at ${price}")
        if dry:
            continue
        if not p:
            p = asc('POST', 'v2/inAppPurchases', {'data': {'type': 'inAppPurchases', 'attributes': {'name': name, 'productId': pid, 'inAppPurchaseType': 'CONSUMABLE', 'familySharable': False,
                    'reviewNote': 'A larger pack of Purple Gems, the same kind of product as the approved gem packs. It is in the Purple Gems sheet: open Menu, then Purple Gems.'},
                    'relationships': {'app': {'data': {'type': 'apps', 'id': app}}}}})['data']
        iap = p['id']
        if not (asc('GET', f'v2/inAppPurchases/{iap}/inAppPurchaseLocalizations', soft=True) or {}).get('data'):
            asc('POST', 'v1/inAppPurchaseLocalizations', {'data': {'type': 'inAppPurchaseLocalizations', 'attributes': {'locale': 'en-US', 'name': name, 'description': desc.split('. ')[0].rstrip('.')},
                'relationships': {'inAppPurchaseV2': ref(iap)}}}, soft=True)
        if asc_price(iap) != price:
            points = asc('GET', f'v2/inAppPurchases/{iap}/pricePoints', params={'filter[territory]': 'USA', 'limit': 8000})['data']
            point = next(x['id'] for x in points if x['attributes']['customerPrice'] in (price, price.rstrip('0')))
            asc('POST', 'v1/inAppPurchasePriceSchedules', {
                'data': {'type': 'inAppPurchasePriceSchedules', 'relationships': {'inAppPurchase': ref(iap), 'baseTerritory': {'data': {'type': 'territories', 'id': 'USA'}},
                         'manualPrices': {'data': [{'type': 'inAppPurchasePrices', 'id': '${price1}'}]}}},
                'included': [{'type': 'inAppPurchasePrices', 'id': '${price1}', 'attributes': {'startDate': None},
                              'relationships': {'inAppPurchaseV2': ref(iap), 'inAppPurchasePricePoint': {'data': {'type': 'inAppPurchasePricePoints', 'id': point}}}}]}, soft=True)
        if not asc('GET', f'v2/inAppPurchases/{iap}/inAppPurchaseAvailability', ok=(200,), soft=True):
            territories = territories or [{'type': 'territories', 'id': t['id']} for t in asc('GET', 'v1/territories', params={'limit': 200})['data']]
            asc('POST', 'v1/inAppPurchaseAvailabilities', {'data': {'type': 'inAppPurchaseAvailabilities', 'attributes': {'availableInNewTerritories': True},
                'relationships': {'inAppPurchase': ref(iap), 'availableTerritories': {'data': territories}}}}, soft=True)
        if not (asc('GET', f'v2/inAppPurchases/{iap}/appStoreReviewScreenshot', soft=True) or {}).get('data'):
            png = review_screenshot(iaps[full(TEMPLATE)]['id'])
            shot = asc('POST', 'v1/inAppPurchaseAppStoreReviewScreenshots', {'data': {'type': 'inAppPurchaseAppStoreReviewScreenshots', 'attributes': {'fileName': 'gem-packs.png', 'fileSize': len(png)},
                       'relationships': {'inAppPurchaseV2': ref(iap)}}}, soft=True)
            if shot:
                for op in shot['data']['attributes']['uploadOperations']:
                    up = requests.request(op['method'], op['url'], headers={h['name']: h['value'] for h in op['requestHeaders']}, data=png[op['offset']:op['offset'] + op['length']], timeout=300)
                    if up.status_code >= 300:   # the upload URL is a signed one: never print it
                        raise RuntimeError(f'review screenshot upload failed: {up.status_code}')
                asc('PATCH', f"v1/inAppPurchaseAppStoreReviewScreenshots/{shot['data']['id']}", {'data': {'type': 'inAppPurchaseAppStoreReviewScreenshots', 'id': shot['data']['id'],
                    'attributes': {'uploaded': True, 'sourceFileChecksum': hashlib.md5(png).hexdigest()}}}, soft=True)
        for _ in range(12):   # the screenshot is processed before the product is ready to submit
            st = asc('GET', f'v2/inAppPurchases/{iap}')['data']['attributes']['state']
            if st != 'MISSING_METADATA':
                break
            time.sleep(10)
        print(f'    state {st}')
        if st == 'READY_TO_SUBMIT':
            sub = asc('POST', 'v1/inAppPurchaseSubmissions', {'data': {'type': 'inAppPurchaseSubmissions', 'relationships': {'inAppPurchaseV2': ref(iap)}}}, soft=True)
            print(f"    submitted for review: {'yes' if sub else 'no'}; state {asc('GET', f'v2/inAppPurchases/{iap}')['data']['attributes']['state']}")


if __name__ == '__main__':
    args = sys.argv[1:]
    if args == ['report']:
        steps = (report_play, report_asc)
    elif args and args[0] == 'sync' and args[1:] in ([], ['--dry-run']):
        dry = bool(args[1:])
        steps = (lambda: sync_play(dry), lambda: sync_asc(dry))
    else:
        sys.exit(__doc__)
    failed = False
    for f in steps:
        try:
            f()
        except Exception as e:  # one store failing must not hide the other
            failed = True
            print(f'  failed: {type(e).__name__}: {str(e)[:1800]}')
    if SOFT_FAILURES:
        print('  not done: ' + ', '.join(SOFT_FAILURES))
    sys.exit(1 if failed or SOFT_FAILURES else 0)
