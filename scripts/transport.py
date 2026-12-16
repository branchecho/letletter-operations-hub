import http.client
import os
from urllib.parse import urlsplit
from urllib.request import getproxies


def https(host, timeout):
    if os.name == "nt" and not os.getenv("CI"):
        proxy = urlsplit(getproxies().get("https", ""))
        if proxy.scheme == "http" and proxy.hostname in ("localhost", "127.0.0.1", "::1") and proxy.port:
            conn = http.client.HTTPSConnection(proxy.hostname, proxy.port, timeout=timeout)
            conn.set_tunnel(host, 443)
            return conn
    return http.client.HTTPSConnection(host, timeout=timeout)
