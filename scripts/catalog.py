"""Pure read adapter. caller supplies the authenticated GraphQL transport."""
from datetime import timedelta
from .shopify_check import require

FIELDS = {
    "variants": "id title sku price inventoryQuantity inventoryPolicy",
    "media": "alt ... on MediaImage{id image{url}}",
    "collections": "id title",
    "metafields": "namespace key type value",
}


def connection(name, more=False):
    args = "first:10" + (",after:$cursor" if more else "")
    if name == "metafields":
        args += ',namespace:"custom"'
    return name + "(" + args + "){pageInfo{hasNextPage endCursor} nodes{" + FIELDS[name] + "}}"


CATALOG = """query Catalog($after:String,$filter:String){
 shop{currencyCode}
 products(first:20,after:$after,query:$filter,sortKey:UPDATED_AT){
 pageInfo{hasNextPage endCursor}
 nodes{id title handle onlineStoreUrl description productType vendor tags status
 createdAt publishedAt updatedAt seo{title description}
 """ + " ".join(connection(k) for k in FIELDS) + "}}}"


def pages(first, fetch):
    seen = set()
    page = first
    while True:
        yield from page["nodes"]
        info = page["pageInfo"]
        if not info["hasNextPage"]:
            return
        cursor = info["endCursor"]
        require(cursor and cursor not in seen, "INVALID_CURSOR")
        seen.add(cursor)
        page = fetch(cursor)


def collect(query, since, until, keys):
    where = "updated_at:<='" + until.isoformat() + "'"
    if since:
        where += " AND updated_at:>='" + (since - timedelta(minutes=10)).isoformat() + "'"

    def fetch(cursor):
        return query(CATALOG, {"filter": where, "after": cursor})

    first = fetch(None)
    currency = first["shop"]["currencyCode"]
    for item in pages(first["products"], lambda c: fetch(c)["products"]):
        for name in FIELDS:
            def more(cursor, field=name):
                doc = "query More($id:ID!,$cursor:String!){product(id:$id){updatedAt " + connection(field, True) + "}}"
                result = query(doc, {"id": item["id"], "cursor": cursor})["product"]
                require(result and result["updatedAt"] == item["updatedAt"], "CHANGED_DURING_READ")
                return result[field]
            item[name] = list(pages(item[name], more))
        item["currency"] = currency
        item["metafields"] = [m for m in item["metafields"] if m["namespace"] == "custom" and m["key"] in keys]
        item["media"] = [m for m in item["media"] if m.get("image")]
        yield item
