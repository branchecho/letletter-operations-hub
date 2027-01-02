"""V1.2 manual read-only probe. No customer, order, or database access."""
import http.client
import json
import os
import time
from urllib.parse import urlencode

DOMAIN = 'qhazc0-sn.myshopify.com'
VERSION = '2026-10'
IDENTITY = 'query VerifyInstall { shop { myshopifyDomain } currentAppInstallation { accessScopes { handle } } }'
PRODUCTS = 'query CheckProducts { products(first: 5) { nodes { id title seo { title description } media(first: 2) { nodes { alt ... on MediaImage { image { url } } } } variants(first: 2) { nodes { sku price inventoryQuantity } } metafields(first: 1) { nodes { namespace key } } collections(first: 1) { nodes { id } } } } }'


class Failure(Exception):
    pass


def require(condition, reason):
    if not condition:
        raise Failure(reason)


def send(path, body, headers):
    # Direct TLS connection, never follow redirects with credentials.
    conn = http.client.HTTPSConnection(DOMAIN, timeout=15)
    try:
        conn.request('POST', path, body, headers)
        response = conn.getresponse()
        return response.status, response.headers, response.read(2_000_000)
    finally:
        conn.close()


def request(path, body, headers, graphql=False):
    for attempt in range(4):
        delay = 2 ** attempt
        try:
            status, meta, raw = send(path, body, headers)
            if status == 429 or 500 <= status < 600:
                if meta.get('Retry-After', '').isdigit():
                    delay = max(delay, int(meta['Retry-After']))
            else:
                require(status == 200, 'HTTP_' + str(status))
                data = json.loads(raw)
                if not graphql:
                    return data
                require(meta.get('X-Shopify-API-Version') == VERSION, 'VERSION_MISMATCH')
                errors = data.get('errors', [])
                if not errors:
                    return data['data']
                codes = {e.get('extensions', {}).get('code') for e in errors}
                require(codes == {'THROTTLED'}, 'ACCESS_DENIED' if 'ACCESS_DENIED' in codes else 'GRAPHQL_ERROR')
        except (OSError, http.client.HTTPException):
            pass
        if attempt < 3 and delay <= 30:
            time.sleep(delay)
        else:
            raise Failure('RETRY_LIMIT')


def connect(require_objects=False):
    env = os.environ
    require(env.get('SHOPIFY_SHOP_DOMAIN') == DOMAIN and
            env.get('SHOPIFY_API_VERSION') == VERSION, 'CONFIG_MISMATCH')
    cid, secret = env.get('SHOPIFY_CLIENT_ID'), env.get('SHOPIFY_CLIENT_SECRET')
    require(cid and secret, 'MISSING_CREDENTIALS')
    auth = request('/admin/oauth/access_token', urlencode(dict(
        grant_type='client_credentials', client_id=cid, client_secret=secret)),
        {'Content-Type': 'application/x-www-form-urlencoded'})
    def effective(values):
        result = {v.strip() for v in values}
        if 'write_products' in result:
            result.add('read_products')
        return result

    scopes = effective(auth.get('scope', '').split(','))
    require(auth.get('access_token') and 'read_products' in scopes and
            scopes <= {'read_products', 'read_metaobjects', 'write_products'} and
            ('write_products' not in scopes or 'read_metaobjects' in scopes), 'SCOPE_MISMATCH')
    require(not require_objects or 'read_metaobjects' in scopes, 'MISSING_READ_METAOBJECTS')

    def query(document, variables=None):
        require(document.lstrip().startswith("query ") and "mutation" not in document.lower(), "READ_ONLY")
        return request('/admin/api/' + VERSION + '/graphql.json',
                       json.dumps({'query': document, 'variables': variables or {}}),
                       {'Content-Type': 'application/json',
                        'X-Shopify-Access-Token': auth['access_token']}, True)

    result = query(IDENTITY)
    require(result['shop']['myshopifyDomain'] == DOMAIN, 'WRONG_STORE')
    require(effective(s['handle'] for s in result['currentAppInstallation']['accessScopes']) ==
            scopes, 'UNEXPECTED_GRANT')
    print('PASS store, API version and read_products')
    return query


def run():
    query = connect()
    rows = query(PRODUCTS)['products']['nodes']
    require(0 < len(rows) <= 5, 'NO_SAMPLE')
    for row in rows:
        require(row['id'] and row['title'] and {'title','description'} <= row['seo'].keys(), 'PRODUCT_SHAPE')
        for key in ('media','metafields','collections','variants'):
            require(isinstance(row[key]['nodes'], list), 'CONNECTION_SHAPE')
        for variant in row['variants']['nodes']:
            require({'sku','price','inventoryQuantity'} <= variant.keys(), 'VARIANT_SHAPE')
    print('PASS product sample query and response structure')


if __name__ == '__main__':
    try:
        run()
    except Failure as exc:
        raise SystemExit(str(exc)) from None
    except Exception:
        raise SystemExit('INVALID_RESPONSE') from None
