"""Versioned weights, explicit applicability, separate inventory signals."""
import hashlib
import json
import re
from .classification import classify, category, KINDS


def assess(p, cfg, duplicates):
    title = p["title"].strip()
    desc = p["description"].strip()
    kind = next((k for k,v in KINDS.items() if category(p["productType"])==v), "")
    known = bool(kind)
    hints = " ".join([title, *p["tags"]])
    letter = bool(re.search(r"\b(letter|alphabet|initial)s?\b", hints, re.I))
    iron = bool(re.search(r"iron[ -]?on", " ".join(p["tags"]), re.I))
    results = classify(p,cfg)
    backing = next((r for r in results if r["code"]=="custom.backing_type" and r["status"]=="通过"),None)
    if backing:
        iron = backing["current"]=="Iron-On"
    group = [[] for _ in range(6)]
    issues, alerts = [], []

    def check(i, weight, code, ok, reason, fix):
        group[i].append((weight, code, ok, reason, fix))

    check(0,6,"title",title,"标题为空","补充英文商品名")
    if title and known:
        check(0,6,"keyword",kind in title.lower(),"标题缺少分类关键词","补充 "+kind)
    if title and letter and known:
        check(0,4,"size",re.search(r'\d+\s*(?:inches|inch|in\b|mm|cm|")',title,re.I),"标题未识别尺寸单位","核实字高并标注尺寸和单位")
    if title and iron:
        check(0,4,"iron",re.search(r"\biron[ -]?on\b",title,re.I),"热贴标题缺少 Iron-On","确认背胶后使用 Iron-On")
    check(1,8,"body",desc,"无描述","补充英文正文")
    if desc:
        check(1,6,"detail",len(desc)>=cfg.get("description_min",80),"描述较短","补充尺寸和材质说明")
        check(1,6,"usage",re.search(r"apply|use|attach|sew|iron|stick|hang",desc,re.I),"未识别使用说明","补充安装或使用方法")
    reviews=[]
    for k in ("title","description"):
        if (p["seo"][k] or "").strip():
            check(2,10,"seo_"+k,bool(re.sub(r"<[^>]*>", "",p["seo"][k]).strip()),"SEO 文案没有可见文本","补充可见的搜索文案")
        else:
            reviews.append(dict(code="seo_"+k,points=0,current=None,status="待复核",
                reason="未单独设置 SEO "+k,fix="核对实际页面默认文案，再决定是否补充"))
    check(3,7,"images",p["media"],"无可用图片","添加商品主图")
    for i,m in enumerate(p["media"]):
        check(3,8/len(p["media"]),"alt_"+m["id"],(m["alt"] or "").strip(),f"第 {i+1} 张图片无 ALT","补充款式及颜色描述")
    for r in results:
        if r["status"] not in ("选填","字段不适用","API读取失败") and r["weight"]:
            check(4,r["weight"],r["code"],r["status"] in ("通过","待复核"),r["reason"],r["fix"])
    variants=p["variants"]
    check(5,2,"variants",variants,"无变体","检查变体设置")
    for v in variants:
        sku=(v["sku"] or "").strip()
        vid=v["id"].split("/")[-1]
        check(5,4/len(variants),"sku_"+vid,sku.startswith(cfg["sku_prefix"]) and len(sku)>len(cfg["sku_prefix"]),vid+" SKU 为空或前缀不符","按 "+cfg["sku_prefix"]+" 规范填写")
        check(5,2/len(variants),"unique_"+vid,not sku or sku.upper() not in duplicates,vid+" SKU 重复","核对全店唯一编码")
        check(5,2/len(variants),"policy_"+vid,v["inventoryPolicy"],vid+" 缺库存策略","核对库存策略")
        qty=v["inventoryQuantity"]
        if qty is None or qty<=0:
            alerts.append({"sku":sku or vid,"quantity":qty,"policy":v["inventoryPolicy"]})
    weights=cfg["weights"]
    if len(weights)!=6 or min(weights)<0 or sum(weights)!=100:
        raise ValueError("Invalid weights")
    total=0
    details={r["code"]:r for r in results}
    current=dict(title=title,keyword=title,size=title,iron=title,body=desc,detail=len(desc),usage=desc,
                 seo_title=p["seo"]["title"],seo_description=p["seo"]["description"],
                 images=len(p["media"]),variants=len(variants))
    for m in p["media"]:
        current["alt_"+m["id"]]=m["alt"]
    for v in variants:
        vid=v["id"].split("/")[-1]
        for key in ("sku_","unique_","policy_"):
            current[key+vid]=v["inventoryPolicy"] if key=="policy_" else v["sku"]
    for limit,checks in zip(weights,group):
        for weight,code,ok,reason,fix in checks:
            if not ok:
                if code in ("size","usage","keyword"):
                    reviews.append(dict(code=code,points=0,current=current[code],status="待复核",reason=reason,fix=fix))
                    continue
                loss=weight*limit/sum(x[0] for x in checks)
                total+=loss
                if code in details:
                    details[code]["points"]=round(loss,2)
                    issues.append(details[code])
                else:
                    value=current.get(code)
                    issues.append(dict(code=code,points=round(loss,2),reason=reason,fix=fix,current=value,
                                       status="字段值不规范" if value else "字段缺失"))
    results.extend(reviews)
    incomplete=any(r["status"]=="API读取失败" for r in results)
    if incomplete:
        issues.extend(r for r in results if r["status"]=="API读取失败")
    codes=sorted(i["code"]+"/"+i["status"] for i in issues)
    fingerprint=hashlib.sha256(json.dumps(codes).encode()).hexdigest()
    return dict(score=None if incomplete else round(100-total),issues=issues,checks=results,
                inventory_alerts=alerts,fingerprint=fingerprint)
