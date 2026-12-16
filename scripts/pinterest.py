"""Pinterest v5. Pin-level analytics can be unavailable for shared Pins."""
from urllib.parse import urlencode,quote


def read(api, resource, start, end):
    user=api("v5/user_account")
    yield "account",end,dict(username=user.get("username"),accountType=user.get("account_type"))
    for b in api.pages("v5/boards","items"):
        yield "boards",end,dict(id=b["id"],name=b.get("name"),pins=b.get("pin_count"))
    for p in api.pages("v5/pins","items"):
        identity=dict(pin=p["id"],board=p.get("board_id"),url=p.get("link"))
        yield "pins",end,dict(**identity,title=p.get("title"))
        args=urlencode(dict(start_date=start,end_date=end,metric_types="IMPRESSION,PIN_CLICK,SAVE,OUTBOUND_CLICK"))
        try:
            stats=api("v5/pins/"+quote(p["id"],safe="")+"/analytics?"+args)
        except RuntimeError:
            yield "unavailable",end,identity
            continue
        for point in stats.get("all",{}).get("daily_metrics",[]):
            if point.get("data_status")=="READY":
                yield "daily",point["date"],dict(**identity,**point.get("metrics",{}))

