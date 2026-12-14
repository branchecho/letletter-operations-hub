"""Classification rules operate on normalized Shopify values, never on labels inferred from titles."""
import math
import re
from .metafields import present

KINDS = {"patch":"Patches", "sticker":"Stickers", "charm":"Charms"}
UNITS = {"mm": .1, "millimeter": .1, "millimetre": .1, "cm": 1, "centimeter": 1,
         "centimetre": 1, "in": 2.54, "inch": 2.54, "inches": 2.54, '"': 2.54}


def category(raw):
    key = re.sub(r"^letter\s+", "", (raw or "").lower().strip())
    return next((name for stem, name in KINDS.items() if key in (stem, name.lower())), None)


def centimeters(raw):
    if not isinstance(raw, dict) or isinstance(raw.get("value"), bool):
        return None
    unit = str(raw.get("unit", "")).strip().lower()
    try:
        n = float(raw["value"]) * UNITS[unit if unit in UNITS else unit.removesuffix("s")]
        return n if math.isfinite(n) and n > 0 else None
    except (KeyError, TypeError, ValueError, OverflowError):
        return None


def evidence(inventory, pid, rules, readable=True):
    by_name = {m["namespace"]+"."+m["key"]: m for m in inventory}
    result = {}
    for key in rules:
        if key in ("productType","collections"):
            continue
        m = by_name.get(key)
        if not readable or not m:
            result[key] = {"error": True}
            continue
        entry = m["values"].get(pid, {})
        if "references" in entry:
            refs = entry["references"]
            if not all(refs):
                result[key] = {"error": True}
                continue
            names = [r.get("displayName") for r in refs]
            result[key] = {"value": names if m["type"].startswith("list.") else names[0]}
        else:
            result[key] = {"value": entry.get("value")}
    return result


def classify(p, cfg):
    kind = category(p["productType"])
    values = dict(p.get("field_values", {}))
    values["productType"] = {"value": p["productType"]}
    values["collections"] = {"value": [x["title"] for x in p["collections"]]}
    checks = {}
    for key, rule in cfg["fields"].items():
        entry = values.get(key, {"error": True})
        value = entry.get("value")
        record = checks[key] = dict(code=key, current=value, status="通过", reason="", fix="",
                                    weight=rule["weight"], points=0)

        def mark(status, reason, fix=""):
            record.update(status=status, reason=reason, fix=fix)

        if not rule["enabled"] or (kind and kind not in rule["types"]) or not rule["types"]:
            mark("字段不适用","此类型未启用")
        elif not kind and key not in ("productType","collections"):
            mark("字段不适用","先确认商品类型")
        elif not rule["required"] or not rule["weight"]:
            mark("选填","仅读取，不计分")
        elif entry.get("error"):
            mark("API读取失败","未能确认字段定义或引用","检查读取权限和引用后重新同步")
        elif not present(value):
            mark("字段缺失",key+" 未填写","按实物补充 "+key)
        elif key=="productType" and not kind:
            mark("字段值不规范","商品大类无法识别","核实 Patches / Stickers / Charms")
        elif key=="custom.letter_height" and centimeters(value) is None:
            mark("字段值不规范","高度必须为正数且单位可换算","核实字母高度和单位，使用 cm、mm 或 inch")
        elif key=="custom.letter_size" and str(value).split()[0].lower() not in ("mini","medium","large"):
            mark("字段值不规范","无法识别尺寸组","核对 Mini / Medium / Large 分组")

    height, size = (checks.get("custom.letter_"+x) for x in ("height","size"))
    if height and size and height["status"] == size["status"] == "通过":
        n = centimeters(height["current"])
        tolerance = cfg["tolerance_cm"]
        bucket = str(size["current"]).split()[0].lower()
        lower, upper = {"mini":(1,3),"medium":(3,7),"large":(7,math.inf)}[bucket]
        expected = "Mini" if n<3 else "Medium" if n<7 else "Large"
        if n < 1:
            size.update(reason="小于 1 cm，待确认分组",status="待复核")
        elif not lower <= n < upper:
            delta = lower-n if n<lower else n-upper
            forgiven = tolerance > 0 and delta <= tolerance+1e-9
            size.update(status="待复核" if forgiven else "字段值相互冲突",
                        reason=f"{n:g} cm 与 {bucket} 分组不一致"+("，在容差内" if forgiven else ""),
                        fix="核对字母本体尺寸，确认是否应为 "+expected)
    return list(checks.values())

