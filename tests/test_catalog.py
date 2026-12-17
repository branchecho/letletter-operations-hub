import unittest
from datetime import datetime, timezone
from scripts.catalog import collect,pages
from scripts.health import assess
from scripts.shopify_check import Failure

def page(nodes,more=False):
    return dict(nodes=nodes,pageInfo=dict(hasNextPage=more,endCursor='next'))

class Catalog(unittest.TestCase):
    def test_loop(self):
        with self.assertRaises(Failure):
            list(pages(page([],True),lambda _:page([],True)))

    def test_collect(self):
        row=dict(id='1',updatedAt='t',media=page([]),collections=page([]),
                 variants=page([1],True),metafields=page([dict(namespace='custom',key='other')]))
        def query(doc,variables):
            if 'query More' in doc:
                return dict(product=dict(updatedAt='t',variants=page([2])))
            self.assertIn("updated_at:>=",variables['filter'])
            return dict(shop=dict(currencyCode='USD'),products=page([row]))
        t=datetime.now(timezone.utc)
        item=list(collect(query,t,t,[]))[0]
        self.assertEqual(item['variants'],[1,2])
        self.assertEqual(item['metafields'],[])

    def test_stock(self):
        cfg=dict(weights=[20,20,20,15,15,10],sku_prefix='LL-',fields={"custom.backing_type":
            dict(required=True,enabled=True,types=["Patches"],weight=2)})
        v=dict(id='v',sku='LL-A',inventoryQuantity=0,inventoryPolicy='DENY')
        p=dict(title='Flower Charm',description='Use '+('detail '*20),productType='Charms',tags=[],
          seo=dict(title='Flower',description='Flower'),media=[dict(id='i',alt='Flower')],metafields=[],collections=[dict(title="Letters")],variants=[v])
        h=assess(p,cfg,set())
        self.assertEqual(h['score'],100)
        self.assertEqual(h['inventory_alerts'][0]['quantity'],0)
        self.assertLess(assess(p,cfg,{'LL-A'})['score'],100)
        p.update(productType='Patches',title='Flower Patch',field_values={"custom.backing_type":{"value":None}})
        self.assertIn('custom.backing_type',[i['code'] for i in assess(p,cfg,set())['issues']])
