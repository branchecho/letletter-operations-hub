import { strict as assert } from "node:assert";
import { test } from "node:test";
import { classify, feed, pilot, status } from "../src/adRules";
const sample = { offer: "shopify_ZZ_1_2", title: "Old English Chenille" };
test("classification and three exact pilot variants", () => {
  assert.equal(classify(sample), "Old English");
  for (const [offer, expected] of pilot)
    assert.equal(classify({ ...sample, offer }), expected);
  assert.equal(classify({ ...sample, title: "Chenille Patch" }), "Chenille");
  assert.equal(classify({ ...sample, title: "Vinyl Stickers" }), "Stickers");
  assert.equal(classify({ ...sample, title: null }), "Others");
});
test("distinguish missing snapshot from matching or conflicting labels", () => {
  assert.equal(status(sample, "Old English"), "未采集");
  const p = { ...sample, customLabels: ["Priority", null, null, null, null] };
  assert.equal(status(p, "Priority"), "已匹配");
  assert.throws(() => feed([p], classify));
  assert.throws(() => feed([sample, sample], classify));
  assert.throws(() => feed([{ ...sample, offer: "=1" }], classify));
  assert.equal(
    feed([sample], classify),
    "id\tcustom_label_0\r\nshopify_ZZ_1_2\tOld English\r\n",
  );
});
import {moveGroup,validLabel,unassigned} from "../src/adRules"
test("custom groups rename and remove without touching other products",()=>{
 const old={a:"我的新品",b:"Priority",c:"我的新品"}
 const renamed=moveGroup(old,"我的新品","主推 1")
 assert.deepEqual(renamed,{a:"主推 1",b:"Priority",c:"主推 1"})
 assert.deepEqual(moveGroup(renamed,"主推 1",unassigned),{a:unassigned,b:"Priority",c:unassigned})
 assert.equal(old.a,"我的新品")
 assert.ok(validLabel("主推 1"))
 assert.ok(!validLabel("pilot"))
 assert.ok(!validLabel("=1"))
 assert.throws(()=>feed([sample],()=>unassigned))
 assert.match(feed([sample],()=>"主推 1"),/主推 1/)
})

import {catalog,single} from "../src/adRules"
test("one global representative before filtering and search",()=>{
 const a={offer:"shopify_ZZ_12_1",title:"Chenille / A"}
 const set={offer:"shopify_ZZ_12_2",title:"Chenille / Full Alphabet Set (A–Z)"}
 const b={offer:"shopify_ZZ_13_1",title:"Stickers / Blue"}
 const rows=[a,set,b]
 assert.deepEqual(catalog(rows,{}).representatives,[set,b])
 assert.deepEqual(catalog(rows,{[set.offer]:"Priority"}).representatives,[set,b])
 assert.deepEqual(catalog(rows,{},{"12":a.offer}).representatives,[a,b])
 assert.equal(catalog(rows,{}).byProduct.get("12")?.length,2)
 assert.ok(single(a))
 assert.ok(!single(set))
 assert.deepEqual(catalog([set,a],{[a.offer]:"Priority"}).representatives,[a])
 assert.deepEqual(catalog([a,b],{},{"12":set.offer}).representatives,[a,b])
})
import {difference,groups} from "../src/adRules"
test("only safe changes qualify, independently of Merchant lag",()=>{
 const p={...sample,customLabels:[null,null,null,null,null]}
 const live={offer:p.offer,active:true,value:"Priority"}
 assert.ok(groups.includes("Excluded"))
 assert.equal(difference(p,"Priority",live),"已匹配")
 assert.equal(difference(p,"Excluded",live),"两端不一致")
 assert.equal(difference(p,"Excluded",{...live,value:null}),"待写入")
 assert.equal(difference(p,"Priority",{...live,active:false}),"不可用")
 assert.equal(difference(p,unassigned,live),"未分组")
 assert.equal(difference(p,"Priority"),"未核验")
 assert.equal(difference(sample,"Excluded",live),"快照不完整")
})
test("excluding a sibling does not displace the full set",()=>{
 const a={offer:"shopify_ZZ_1_1",title:"Letters / A"}
 const set={...sample,title:"Full Alphabet Set"}
 assert.deepEqual(catalog([a,set],{[a.offer]:"Excluded"}).representatives,[set])
})
