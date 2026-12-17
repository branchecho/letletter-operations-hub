"""In-memory exercise of the actual sync runner using synthetic products."""
from contextlib import contextmanager
from datetime import datetime
from subprocess import Popen, PIPE
from unittest import TestCase
from unittest.mock import patch
import os
import json
from scripts.sync import sync


class DB:
    def __init__(self, proc):
        self.proc = proc

    def execute(self, query, params=()):
        print(json.dumps([query,params],default=str),file=self.proc.stdin,flush=True)
        self.rows=json.loads(self.proc.stdout.readline())
        if isinstance(self.rows,dict):
            raise AssertionError(self.rows)
        # Restore psycopg's timestamptz values after JSON transport.
        if "max(watermark)" in query:
            self.rows[0]=[datetime.fromisoformat(t) if t else None for t in self.rows[0]]
        return self

    def __iter__(self):
        return iter(self.rows)

    def fetchone(self):
        return self.rows[0]

    def fetchall(self):
        return self.rows

    @contextmanager
    def transaction(self):
        self.execute("begin")
        try:
            yield
            self.execute("commit")
        except Exception:
            self.execute("rollback")
            raise


class Pipeline(TestCase):
    @patch.dict(os.environ,{"GITHUB_RUN_ID":"1","GITHUB_RUN_ATTEMPT":"1","FULL_SYNC":"false"})
    def test_pipeline(self):
        def page(nodes):
            return dict(nodes=nodes,pageInfo=dict(hasNextPage=False))
        def product(i):
            return dict(id=str(i),title="Letter Patch",handle="item"+str(i),publishedAt="2020-01-01",
              createdAt="2020-01-01",updatedAt="2025-01-01",tags=[],status="ACTIVE",productType="Patches",
              description="",seo=dict(title=None,description=None),collections=page([]),
              variants=page([]),media=page([]),metafields=page([]))
        def read(doc,variables):
            if doc.startswith("query Census"):
                return dict(productsCount=dict(count=12,precision="EXACT"),productVariantsCount=dict(count=0,precision="EXACT"))
            if doc.startswith("query Definitions"):
                return dict(metafieldDefinitions=page([dict(name=k,namespace="custom",key=k,type=dict(name="dimension"))
                    for k in ("letter_height","letter_size","letter_type","letter_style","backing_type")]))
            return dict(shop=dict(currencyCode="USD"),products=page([product(i) for i in range(12)]))
        with Popen(["node","tests/pipeline.mjs"],text=True,stdin=PIPE,stdout=PIPE) as proc:
            db=DB(proc)
            sync(db,lambda:read)
            self.assertEqual(db.execute("select count(*)::int from ll_optimization_tasks").fetchone(),[10])
            self.assertEqual(db.execute("select count(*)::int from ll_product_health where score<100").fetchone(),[12])
            os.environ["GITHUB_RUN_ATTEMPT"]="2"
            def broken(doc,variables):
                if "filter" not in variables:
                    return read(doc,variables)
                self.assertIn("updated_at:>=",variables["filter"])
                data=read(doc,variables)
                data["products"]["nodes"][0]["title"]="Changed"
                data["products"]["nodes"][1]["description"]=None
                return data
            with self.assertRaises(AttributeError):
                sync(db,lambda:broken)
            self.assertEqual(db.execute("select title from ll_products where id='0'").fetchone(),["Letter Patch"])
            self.assertEqual(db.execute("select status from ll_sync_logs where run_key='1-2'").fetchone(),["failed"])
