"""Pinterest OAuth for the account owner's public Pins. No token logging."""
import base64
import json
import secrets
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlencode, urlsplit
from .transport import https

REDIRECT = "http://localhost:57483/pinterest/callback"
SCOPES = {"user_accounts:read", "boards:read", "pins:read"}


def consent_url(client_id, state):
    return "https://www.pinterest.com/oauth/?" + urlencode(dict(
        client_id=client_id, redirect_uri=REDIRECT, response_type="code",
        scope=",".join(sorted(SCOPES)), state=state))


def callback(host, path, state):
    target = urlsplit(REDIRECT)
    url = urlsplit(path)
    params = parse_qs(url.query, keep_blank_values=True)
    if (host != target.netloc or url.path != target.path or url.netloc or url.scheme
            or params.get("state") != [state] or "error" in params
            or len(params.get("code", [])) != 1):
        return None
    return params["code"][0] or None


def exchange(client_id, secret, *, code=None, refresh_token=None):
    if bool(code) == bool(refresh_token):
        raise ValueError("GRANT")
    form = (dict(grant_type="authorization_code", code=code, redirect_uri=REDIRECT)
            if code else dict(grant_type="refresh_token", refresh_token=refresh_token))
    auth = base64.b64encode(f"{client_id}:{secret}".encode()).decode()
    conn = https("api.pinterest.com", timeout=30)
    try:
        conn.request("POST", "/v5/oauth/token", urlencode(form), {
            "Authorization": "Basic " + auth, "Content-Type": "application/x-www-form-urlencoded"})
        response = conn.getresponse()
        if response.status != 200:
            raise ValueError("PINTEREST_AUTH")
        data = json.load(response)
    finally:
        conn.close()
    if set(data.get("scope", "").replace(",", " ").split()) != SCOPES:
        raise ValueError("SCOPE")
    if not data.get("access_token") or not data.get("refresh_token") or int(data.get("expires_in", 0)) < 300:
        raise ValueError("TOKEN")
    return data


def authorize(client_id, secret):
    state = secrets.token_urlsafe(32)
    codes = []

    class Handler(BaseHTTPRequestHandler):
        timeout = 5

        def log_message(self, *args):
            pass

        def do_GET(self):
            code = callback(self.headers.get("Host"), self.path, state)
            if code:
                codes.append(code)
            self.send_response(200 if code else 400)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Referrer-Policy", "no-referrer")
            self.end_headers()
            self.wfile.write(b"Return to LetLetter." if code else b"Invalid request.")

    with HTTPServer(("127.0.0.1", urlsplit(REDIRECT).port), Handler) as server:
        server.timeout = 1
        deadline = time.monotonic() + 900
        import webbrowser
        if not webbrowser.open(consent_url(client_id, state), new=2):
            raise RuntimeError("BROWSER")
        while not codes and time.monotonic() < deadline:
            server.handle_request()
    if not codes:
        raise TimeoutError("CONSENT")
    return exchange(client_id, secret, code=codes[0])
