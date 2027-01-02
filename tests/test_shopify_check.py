import json
import unittest
from unittest.mock import patch
from scripts import shopify_check as c


class Check(unittest.TestCase):
    @patch.dict(c.os.environ, {'SHOPIFY_SHOP_DOMAIN': c.DOMAIN,
                'SHOPIFY_API_VERSION': c.VERSION, 'SHOPIFY_CLIENT_ID': 'fixture',
                'SHOPIFY_CLIENT_SECRET': 'fixture'}, clear=True)
    def test_flow_and_rejections(self):
        auth = dict(access_token='fixture', scope='read_products')
        identity = dict(shop=dict(myshopifyDomain=c.DOMAIN),
                        currentAppInstallation=dict(accessScopes=[dict(handle='read_products')]))
        row = dict(id='fixture', title='fixture', seo=dict(title=None, description=None),
                   variants=dict(nodes=[dict(sku=None, price='1', inventoryQuantity=0)]),
                   media=dict(nodes=[]), collections=dict(nodes=[]), metafields=dict(nodes=[]))
        with patch.object(c, 'request', side_effect=[auth, identity, dict(products=dict(nodes=[row]))]) as request:
            c.run()
            for call in request.call_args_list[1:]:
                self.assertTrue(json.loads(call.args[1])['query'].startswith('query '))
        for scope in ['read_products,read_metaobjects', 'write_products,read_metaobjects',
                      'read_products,read_metaobjects,write_products']:
            handles = set(scope.split(',')) | {'read_products'}
            grant = dict(identity, currentAppInstallation=dict(accessScopes=[dict(handle=h) for h in handles]))
            with patch.object(c, 'request', side_effect=[dict(auth, scope=scope), grant]) as req:
                query = c.connect(require_objects=True)
                with self.assertRaises(c.Failure):
                    query('mutation Test { x }')
                self.assertEqual(req.call_count, 2)
        with patch.object(c, 'request', return_value=dict(auth, scope='read_products,read_metaobjects,write_orders')), self.assertRaises(c.Failure):
            c.connect(require_objects=True)
        for bad in [[dict(auth, scope='write_products')], [auth, dict(identity, shop=dict(myshopifyDomain='other'))],
                    [auth, identity, dict(products=dict(nodes=[]))]]:
            with patch.object(c, 'request', side_effect=bad), self.assertRaises(c.Failure):
                c.run()
        with patch.dict(c.os.environ, SHOPIFY_SHOP_DOMAIN='invalid'), patch.object(c, 'send') as send:
            with self.assertRaises(c.Failure):
                c.run()
            send.assert_not_called()

    @patch.object(c.time, 'sleep')
    def test_throttle(self, sleep):
        meta = {'X-Shopify-API-Version': c.VERSION}
        with patch.object(c,'send',side_effect=[(429,{'Retry-After':'3'},b''),
            (200,meta,b'{"errors":[{"extensions":{"code":"THROTTLED"}}]}'),
            (200,meta,b'{"data":{}}')]):
            self.assertEqual(c.request('/', '', {}, True), {})
            self.assertEqual(sleep.call_count, 2)

    def test_safe_failure(self):
        for status,meta,body in [(302,{},b''),(401,{},b''),(200,{},b'{}'),
            (200,{'X-Shopify-API-Version': c.VERSION},b'{"errors":[{"message":"private"}]}')]:
            with patch.object(c,'send',return_value=(status,meta,body)), self.assertRaises(c.Failure) as failure:
                c.request('/', '', {}, True)
            self.assertNotIn('private', str(failure.exception))
