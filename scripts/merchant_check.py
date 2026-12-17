"""Interactive Merchant preflight only. No registration, mutation or token storage."""
import json
import sys
from .google_readonly import _desktop
from .transport import https


def check(client, account):
    if client.get("project_id") != "letletter-operations-hub" or not account.isascii() or not account.isdigit():
        raise ValueError()
    token = _desktop(client, True, "https://www.googleapis.com/auth/content", "online")["access_token"]
    conn = https("merchantapi.googleapis.com", timeout=25)
    try:
        conn.request("GET", "/accounts/v1/accounts/" + account,
                     headers={"Authorization": "Bearer " + token})
        response = conn.getresponse()
        data = json.load(response)
        if response.status == 200 and data.get("name") == "accounts/" + account:
            return "ACCOUNT_READ_OK"
        message = data.get("error", {}).get("message", "").lower()
        if response.status == 401 and "not registered" in message and "project" in message:
            return "PROJECT_NOT_REGISTERED"
        return "ACCESS_UNCONFIRMED"
    finally:
        conn.close()


if __name__ == "__main__":
    try:
        with open(sys.argv[1], encoding="utf8") as file:
            result = check(json.load(file)["installed"], sys.argv[2])
        print(result)
        sys.exit(0 if result == "ACCOUNT_READ_OK" else 1)
    except Exception:
        raise SystemExit("MERCHANT_CHECK_FAILED") from None
