from unittest import TestCase
from pathlib import Path
import json
from scripts.health import assess
from scripts.classification import centimeters, evidence


class Rules(TestCase):
    def setUp(self):
        fields=json.loads(Path('src/defaultRules.json').read_text())
        self.cfg=dict(fields=fields,weights=[20,20,20,15,15,10],sku_prefix="LL-",tolerance_cm=.1)
        self.values={k:{"value":"ok"} for k in fields}
        self.values["custom.letter_size"]["value"]="Mini (1–2.9 cm)"
        self.p=dict(productType="Letter Charms",title="Letter Charm 3 cm",description="Use "+"x"*90,
            tags=[],field_values=self.values,collections=[dict(title="Letters")],
            seo=dict(title="Title",description="Desc"),media=[dict(id='m',alt='Alt')],
            variants=[dict(id="v",sku="LL-A",inventoryQuantity=2,inventoryPolicy="DENY")])

    def run_check(self,n=3,unit="cm"):
        self.values["custom.letter_height"]={"value":dict(value=n,unit=unit)}
        return assess(self.p,self.cfg,set())

    def test_units_and_conflict(self):
        self.assertEqual(centimeters({"value":1,"unit":"INCHES"}),2.54)
        for n,u in [(30,"mm"),(3.1,"cm"),(1,"inch")]:
            self.assertEqual(self.run_check(n,u)["score"],100)
        for n,u in [(33,"mm"),(3.3,"CENTIMETERS"),(1.3,"in")]:
            h=self.run_check(n,u)
            self.assertEqual(len(h["issues"]),1)
            self.assertEqual(h["issues"][0]["status"],"字段值相互冲突")
            self.assertEqual(h["issues"][0]["points"],2.31)
        self.cfg["tolerance_cm"]=0
        self.assertEqual(len(self.run_check()["issues"]),1)

    def test_zero_and_unknown_unit(self):
        for n,u in [(0,"cm"),(-1,"in"),(1,"kg")]:
            h=self.run_check(n,u)
            self.assertEqual(len(h["issues"]),1)
            self.assertEqual(h["issues"][0]["status"],"字段值不规范")

    def test_read_failure_and_missing(self):
        self.values["custom.backing_type"]={"error":True}
        self.assertEqual(self.run_check()["score"],100)
        self.p.update(productType="Letter Patches",title="Letter Patch 3 cm")
        h=self.run_check()
        self.assertIsNone(h["score"])
        self.assertEqual(h["issues"][0]["status"],"API读取失败")
        self.values["custom.backing_type"]={"value":None}
        self.assertEqual(self.run_check()["score"],98)
        self.cfg["fields"]["custom.backing_type"]["required"]=False
        self.assertEqual(self.run_check()["score"],100)

    def test_unknown_type_no_cascade(self):
        self.p["productType"]=""
        self.values.clear()
        self.assertEqual([x["code"] for x in self.run_check()["issues"]],["productType"])

    def test_reference(self):
        rules={"custom.style":{}}
        field=dict(namespace="custom",key="style",type="metaobject_reference",values={"p":{"references":[None]}})
        self.assertTrue(evidence([field],"p",rules)["custom.style"]["error"])
        field["values"]["p"]["references"]=[dict(displayName="Bold")]
        self.assertEqual(evidence([field],"p",rules)["custom.style"]["value"],"Bold")
        self.assertIsNone(evidence([field],"x",rules)["custom.style"]["value"])
        self.assertTrue(evidence([],"p",rules)["custom.style"]["error"])

    def test_review_not_missing_and_no_cascade(self):
        self.p["seo"]=dict(title=None,description=None)
        self.p["description"]=""
        self.p["title"]=""
        h=self.run_check(2)
        self.assertEqual([i["code"] for i in h["issues"]],["title","body"])
        self.assertEqual([i["code"] for i in h["checks"] if i["status"]=="待复核"],["seo_title","seo_description"])

