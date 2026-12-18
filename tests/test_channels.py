import unittest
from scripts import merchant,analytics,search,pinterest
from scripts.channels import API


class Fake(API):
    def __init__(self):
        self.samples=[]
    def __call__(self,path,body=None):
        if "runReport" in path:
            if body["dimensions"]==[{"name":"hostName"}]:
                return {"rows":[{"dimensionValues":[{"value":"letletter.com"}],"metricValues":[{"value":"1"}]}]}
            assert "hostName" in str(body["dimensionFilter"])
            return {"rowCount":0}
        if "searchAnalytics" in path:
            return {"rows":[]}
        if "reports:" in path:
            assert "marketing_method = 'ORGANIC'" in body["query"]
            return {"results":[dict(productPerformanceView=dict(date=dict(year=2026,month=1,day=2),
                marketingMethod="ORGANIC",offerId="x",impressions="10",clicks="0"))]}
        if "products/" in path:
            return {"products":[dict(offerId="x",name="US",productAttributes=dict(link="https://example.invalid"))]}
        if "pins/" in path:
            raise RuntimeError()
        if "pins" in path:
            return {"items":[{"id":"1"}]}
        return {}


class Reports(unittest.TestCase):
    def test_unknown_property(self):
        for host in ("other.invalid","notletletter.com","letletter.com.invalid","(not set)"):
            def wrong(*args):
                return {"rows":[{"dimensionValues":[{"value":host}],"metricValues":[{"value":"50"}]}]}
            with self.assertRaisesRegex(ValueError,"SITE_NOT_VERIFIED"):
                list(analytics.read(wrong,"1","a","b"))
    def test_organic_sparse_period(self):
        class Sparse(Fake):
            def pages(self,*args):
                yield {"productPerformanceView":dict(marketingMethod="ORGANIC",
                    date=dict(year=2026,month=1,day=3), impressions="0", clicks="2", clickThroughRate=0)}
        rows=list(merchant.organic(Sparse(),"accounts/1","2026-01-01","2026-01-07",{}))
        self.assertEqual(len(rows),1)
        self.assertEqual(rows[0][1],"2026-01-03")
        self.assertIsNone(rows[0][2]["ctr"])
        self.assertEqual(rows[0][2]["clicks"],"2")

    def test_reject_ads(self):
        class Mixed(Fake):
            def pages(self,*args):
                yield {"productPerformanceView":{"marketingMethod":"ADS"}}
        with self.assertRaisesRegex(ValueError,"UNEXPECTED_MARKETING_METHOD"):
            list(merchant.organic(Mixed(),"accounts/1","2026-01-01","2026-01-02",{}))

    def test_product_pagination(self):
        paths=[]
        class ShortPage(Fake):
            def __call__(self,path,body=None):
                paths.append(path)
                if len(paths)==1:
                    return {"products":[],"nextPageToken":"next/+"}
                return {"products":[{"name":"item"}]}
        self.assertEqual(list(ShortPage().pages("products/v1/accounts/1/products","products")),[{"name":"item"}])
        self.assertTrue(all("pageSize=250" in path for path in paths))
        self.assertIn("pageToken=next%2F%2B",paths[1])

    def test_free(self):
        rows=list(merchant.read(Fake(),"123","2026-01-01","2026-01-02"))
        self.assertEqual(rows[-1][2]["clicks"],"0")
        self.assertEqual(rows[-1][2]["ctr"],0)
        self.assertEqual(rows[-1][2]["url"],"https://example.invalid")

    def test_absence(self):
        self.assertEqual(list(analytics.read(Fake(),"1","a","b")),[])
        self.assertEqual(len(list(search.read(Fake(),"sc-domain:example.invalid","a","b"))),1)
        self.assertEqual(list(pinterest.read(Fake(),"","a","b"))[-1][0],"unavailable")

    def test_repeat_cursor(self):
        class Repeat(Fake):
            def __call__(self,path,body=None):
                return {"items":[], "bookmark":"same"}
        with self.assertRaises(RuntimeError):
            list(Repeat().pages("v5/pins","items"))

    def test_write_denied(self):
        with self.assertRaises(ValueError):
            API("merchant","",[])("products/update",{})


class Decisions(unittest.TestCase):
    def test_query_page_pair(self):
        class Search(Fake):
            def __call__(self,path,body=None):
                if body and body.get("dimensions")==["date","query","page"]:
                    return {"rows":[{"keys":["2025-01-01","letters","/products/x"],"clicks":0}]}
                return super().__call__(path,body)
        rows=[d for k,_,d in search.read(Search(),"site","a","b") if k=="queryPage"]
        self.assertEqual(rows,[dict(query="letters",url="/products/x",clicks=0)])

    def test_processed_attributes(self):
        class Merchant(Fake):
            def pages(self,path,*args):
                if "products/" in path:
                    yield dict(offerId="a",name="b",productAttributes=dict(price={"amountMicros":"0"},imageLink="https://example.invalid/a.jpg"))
        item=next(d for k,_,d in merchant.read(Merchant(),"1","a","b") if k=="products")
        self.assertEqual(item["price"]["amountMicros"],"0")
        self.assertEqual(item["imageLink"],"https://example.invalid/a.jpg")
        self.assertIsNone(item["salePrice"])

class Reconciliation(unittest.TestCase):
    def test_no_imputation(self):
        rows = list(merchant.reconcile(Fake(),"accounts/1","2026-01-01","2026-01-02",[]))
        self.assertEqual(rows[0][2]["result"],"两端均无记录")
        self.assertIsNone(rows[0][2]["totalClicks"])
        self.assertEqual(rows[1][2]["result"],"无商品明细")
        self.assertEqual(rows[1][2]["totalClicks"],0)
