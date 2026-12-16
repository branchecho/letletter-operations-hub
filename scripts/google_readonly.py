"""Desktop authorization for a single read-only Google source. Never log tokens."""
import base64
import hashlib
from .transport import https
import json
import secrets
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlencode, urlsplit, parse_qs

SCOPES = {s: "https://www.googleapis.com/auth/" + name + ".readonly"
          for s, name in (("search", "webmasters"), ("analytics", "analytics"))}


def exchange(source, form):
    return _exchange(SCOPES[source], form)


def _exchange(expected, form):
    conn = https("oauth2.googleapis.com", timeout=25)
    try:
        conn.request("POST", "/token", urlencode(form),
                     {"Content-Type": "application/x-www-form-urlencoded"})
        response = conn.getresponse()
        if response.status != 200:
            raise ValueError("TOKEN")
        data = json.load(response)
        if data.get("scope") != expected or not data.get("access_token"):
            raise ValueError("SCOPE")
        return data
    finally:
        conn.close()


def refresh(source, config, *, require_long_term=False):
    if source not in SCOPES or config["source"] != source:
        raise ValueError("SOURCE")
    form = {k: config[k] for k in ("client_id","client_secret","refresh_token")}
    data = exchange(source, dict(form, grant_type="refresh_token"))
    if require_long_term and ("refresh_token_expires_in" in data or int(data.get("expires_in", 0)) < 300):
        raise ValueError("TIME_LIMITED_GRANT")
    return data["access_token"]


def callback(path, state):
    parsed = urlsplit(path)
    params = parse_qs(parsed.query)
    if parsed.path != "/" or params.get("state") != [state] or len(params.get("code", [])) != 1:
        return None
    return params["code"][0]


def authorize(source, client, manual=False):
    data = _desktop(client, manual, SCOPES[source], "offline")
    return dict(client_id=client["client_id"],client_secret=client["client_secret"],
                source=source,refresh_token=data["refresh_token"])


def _desktop(client, manual, scope, access):
    state = secrets.token_urlsafe(32)
    verifier = secrets.token_urlsafe(64)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    codes = []

    class Handler(BaseHTTPRequestHandler):
        timeout = 8
        def log_message(self, *args):
            pass

        def do_GET(self):
            if self.headers.get("Host") != f"127.0.0.1:{server.server_port}":
                self.send_error(400)
                return
            if self.path == "/start":
                self.send_response(302)
                self.send_header("Location", target)
                self.send_header("Cache-Control", "no-store")
                self.send_header("Referrer-Policy", "no-referrer")
                self.end_headers()
                return
            code = callback(self.path, state)
            if code:
                codes.append(code)
            self.send_response(200 if code else 400)
            self.send_header("Cache-Control","no-store")
            self.send_header("Referrer-Policy","no-referrer")
            self.end_headers()
            self.wfile.write(b"Return to LetLetter terminal." if code else b"Invalid or cancelled.")

    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        server.timeout = 1
        redirect = f"http://127.0.0.1:{server.server_port}/"
        query = dict(client_id=client["client_id"], redirect_uri=redirect, response_type="code",
                     state=state, scope=scope, code_challenge=challenge,
                     code_challenge_method="S256", access_type=access, prompt="select_account consent")
        target = "https://accounts.google.com/o/oauth2/v2/auth?" + urlencode(query)
        start = redirect + "start"
        print("Local sign-in (15 minutes):", start, flush=True)
        if not manual:
            try:
                webbrowser.open(start, new=2)
            except (webbrowser.Error, OSError):
                pass
        end = time.monotonic() + 900
        while not codes and time.monotonic() < end:
            server.handle_request()
    if not codes:
        raise SystemExit("Timed out waiting for Google callback.")
    print("Callback received. Checking token.", flush=True)
    creds = {k:client[k] for k in ("client_id","client_secret")}
    return _exchange(scope, dict(creds,code=codes[0], grant_type="authorization_code",
                                code_verifier=verifier,redirect_uri=redirect))


def main():
    import argparse
    import subprocess
    from .channels import API
    parser = argparse.ArgumentParser()
    parser.add_argument("source",choices=SCOPES)
    parser.add_argument("client")
    parser.add_argument("resource")
    parser.add_argument("--save-to-github",action="store_true")
    parser.add_argument("--manual",action="store_true")
    args = parser.parse_args()
    with open(args.client, encoding="utf8") as f:
        client = json.load(f)["installed"]
    if client["project_id"] != "letletter-operations-hub":
        raise ValueError()
    config = authorize(args.source, client, args.manual)
    api = API(args.source, refresh(args.source,config), [])
    if args.source == "search":
        from urllib.parse import quote
        site = api("webmasters/v3/sites/"+quote(args.resource,safe=""))
        if site.get("permissionLevel") not in ("siteOwner","siteFullUser","siteRestrictedUser"):
            raise ValueError()
    else:
        if not args.resource.isdigit():
            raise ValueError()
        from .analytics import verify_site
        verify_site(api,args.resource,"yesterday")
    print("Read-only resource check passed.")
    if args.save_to_github:
        subprocess.run(["gh","secret","set","GOOGLE_OAUTH_JSON","--repo",
                        "branchecho/letletter-operations-hub","--env",args.source+"-sync"],
                       input=json.dumps(config).encode(),check=True, capture_output=True)
        print("Environment secret saved.")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        raise SystemExit("OAuth operation failed. Check client, consent, resource and GitHub environment.") from None
