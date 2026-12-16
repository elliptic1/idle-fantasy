#!/usr/bin/env python3
"""Keep Apple's certificate list from filling up with CI leftovers.

Cloud signing (-allowProvisioningUpdates) on a fresh GitHub runner creates a new "Created via API" Apple
Development certificate every run, and its private key dies with the runner. After about 10 runs Apple
refuses to create more and the iOS build fails ("Your account has reached the maximum number of
certificates", 2026-12-16, v1.1.11).

  ci-dev-cert.py snapshot FILE   record the certificate ids that exist before the archive
  ci-dev-cert.py revoke FILE     revoke the "Created via API" development certificates made since then

Env: ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8. Needs pyjwt + cryptography.
"""
import json, os, sys, time, urllib.request
import jwt

def call(method, path):
    now = int(time.time())
    tok = jwt.encode({'iss': os.environ['ASC_ISSUER_ID'], 'iat': now, 'exp': now + 600, 'aud': 'appstoreconnect-v1'},
                     os.environ['ASC_KEY_P8'], algorithm='ES256', headers={'kid': os.environ['ASC_KEY_ID']})
    req = urllib.request.Request('https://api.appstoreconnect.apple.com' + path, method=method,
                                 headers={'Authorization': f'Bearer {tok}'})
    with urllib.request.urlopen(req) as r:
        body = r.read()
    return json.loads(body) if body else {}

def certs():
    return call('GET', '/v1/certificates?limit=200')['data']

cmd, path = sys.argv[1], sys.argv[2]
if cmd == 'snapshot':
    json.dump([c['id'] for c in certs()], open(path, 'w'))
elif cmd == 'revoke':
    before = set(json.load(open(path)))
    for c in certs():
        a = c['attributes']
        if c['id'] not in before and a['certificateType'] == 'DEVELOPMENT' and a.get('displayName') == 'Created via API':
            call('DELETE', f"/v1/certificates/{c['id']}")
            print('revoked this run\'s development certificate', c['id'])
else:
    sys.exit(__doc__)
