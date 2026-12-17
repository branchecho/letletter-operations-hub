from unittest import TestCase
from scripts.metafields import discover


class Discovery(TestCase):
    def test_paging_resolution_and_presence(self):
        def page(nodes, cursor=None):
            return dict(nodes=nodes,pageInfo=dict(hasNextPage=bool(cursor),endCursor=cursor))

        def field(kind,value):
            return dict(namespace="other",key=kind,type=kind,jsonValue=value)

        def query(doc, args):
            if doc.startswith("query Definitions"):
                return dict(metafieldDefinitions=page([],"next" if not args["after"] else None))
            if doc.startswith("query Scan"):
                return dict(products=page([dict(id="a",updatedAt="x",productType="Charms",
                    metafields=page([field("boolean",False),field("number_integer",0),
                        field("single_line_text_field","  "),field("dimension",{"value":2,"unit":"INCHES"}),
                        field("list.metaobject_reference",["a","b"])],"more"))]))
            if doc.startswith("query MoreFields"):
                return dict(product=dict(updatedAt="x",metafields=page([field("metaobject_reference","a")])))
            self.assertEqual(args["ids"],["a","b"])
            return dict(nodes=[dict(id="a",displayName="Example",fields=[dict(key="x",jsonValue="abc")]),None])

        rows = {r["key"]:r for r in discover(query)}
        self.assertEqual(rows["boolean"]["examples"],[False])
        self.assertEqual(rows["number_integer"]["filled"],1)
        self.assertEqual(rows["single_line_text_field"]["filled"],0)
        self.assertEqual(rows["dimension"]["examples"][0]["value"],2)
        self.assertEqual(rows["list.metaobject_reference"]["unresolved"],1)
        self.assertEqual(rows["metaobject_reference"]["values"]["a"]["references"][0]["fields"][0]["jsonValue"],"abc")

