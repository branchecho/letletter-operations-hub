"""Read-only PRODUCT inventory. Never emit values to stdout or artifacts."""
import json
from .catalog import pages
from .shopify_check import require

DEFS = """query Definitions($after:String){
 metafieldDefinitions(ownerType:PRODUCT, first:100, after:$after){
 pageInfo{hasNextPage endCursor}
 nodes{id name namespace key type{name} description validations{name value}}}}"""
FIELDS = """pageInfo{hasNextPage endCursor} nodes{namespace key type jsonValue}"""
SCAN = """query Scan($after:String){
 products(first:20,after:$after){pageInfo{hasNextPage endCursor}
 nodes{id updatedAt productType metafields(first:25){""" + FIELDS + "}}}}"
MORE = """query MoreFields($id:ID!,$after:String!){
 product(id:$id){updatedAt metafields(first:100,after:$after){""" + FIELDS + "}}}"
OBJECTS = """query Resolve($ids:[ID!]!){nodes(ids:$ids){
 ... on Metaobject{id displayName type fields{key type jsonValue}}}}"""


def present(value):
    return value is not None and value != [] and value != {} and (
        not isinstance(value, str) or bool(value.strip()))


def discover(query, scanned=None):
    def stream(doc, name):
        def fetch(cursor):
            return query(doc, {"after": cursor})[name]
        return pages(fetch(None), fetch)

    fields, products, refs = {}, set(), {}
    for d in stream(DEFS, "metafieldDefinitions"):
        fields[d['namespace'], d['key']] = dict(d, type=d['type']['name'], values={})
    for p in stream(SCAN, "products"):
        pid = p["id"]
        require(pid not in products, "DUPLICATE_PRODUCT")
        products.add(pid)
        if scanned is not None:
            scanned[pid] = p["updatedAt"]

        def more(cursor):
            item = query(MORE, dict(id=pid, after=cursor))["product"]
            require(item and item["updatedAt"] == p["updatedAt"], "CHANGED_DURING_READ")
            return item["metafields"]

        for m in pages(p["metafields"], more):
            ns, key, kind, raw = (m[k] for k in ("namespace", "key", "type", "jsonValue"))
            field = fields.setdefault((ns, key), dict(namespace=ns, key=key, type=kind,
                name=key, description="", validations=[], values={}))
            require(field['type'] == kind, "FIELD_TYPE_CHANGED")
            if not present(raw):
                continue
            field["values"][pid] = dict(productType=p["productType"], value=raw)
            if kind.removeprefix("list.") in ("metaobject_reference", "mixed_reference"):
                for gid in raw if isinstance(raw, list) else [raw]:
                    refs[gid] = None
    ids = list(refs)
    for start in range(0, len(ids), 50):
        for obj in query(OBJECTS, {"ids": ids[start:start+50]})["nodes"]:
            if obj:
                refs[obj["id"]] = obj

    for field in fields.values():
        unresolved = 0
        examples = []
        for entry in field["values"].values():
            value = entry["value"]
            if field["type"].removeprefix("list.") in ("metaobject_reference", "mixed_reference"):
                objects = [refs[g] for g in (value if isinstance(value, list) else [value])]
                entry["references"] = objects
                unresolved += int(None in objects)
                value = [o["displayName"] for o in objects if o]
                if not value:
                    continue
            if value not in examples and len(examples) < 3:
                examples.append(value)
        field.update(total=len(products), filled=len(field["values"]), examples=examples,
                     unresolved=unresolved)
    return list(fields.values())


def save(db, inventory):
    # Run within the catalog transaction. Keep drafts but invalidate when definitions change.
    db.execute("update public.ll_fields set active=false where active")
    for item in inventory:
        meta = {k:v for k,v in item.items() if k not in
                ("values","total","filled","examples","unresolved")}
        db.execute("""insert into public.ll_fields as f
          (namespace,key,definition,total,filled,examples,unresolved,entries)
          values (%s,%s,%s::jsonb,%s,%s,%s::jsonb,%s,%s::jsonb)
          on conflict(namespace,key) do update set active=true, checked_at=now(),
          draft=case when f.definition=excluded.definition then f.draft else '{}'::jsonb end,
          definition=excluded.definition,total=excluded.total,filled=excluded.filled,
          examples=excluded.examples,unresolved=excluded.unresolved,entries=excluded.entries""",
          (item["namespace"],item["key"],json.dumps(meta),item["total"],item["filled"],
           json.dumps(item["examples"]),item["unresolved"],json.dumps(item["values"])))

