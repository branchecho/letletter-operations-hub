from unittest import TestCase
from unittest.mock import patch
from scripts import transport


class TransportTest(TestCase):
    @patch("scripts.transport.http.client.HTTPSConnection")
    @patch("scripts.transport.getproxies")
    @patch("scripts.transport.os")
    def test_local_proxy(self, system, proxies, connect):
        system.name = "nt"
        system.getenv.return_value = None
        proxies.return_value = {"https": "http://127.0.0.1:8888"}
        host = "oauth2.googleapis.com"
        transport.https(host, 6)
        connect.assert_called_once_with("127.0.0.1", 8888, timeout=6)
        connect.return_value.set_tunnel.assert_called_once_with(host, 443)
        for ci, proxy in [(None, "http://example.invalid:8080"), ("true", "http://localhost:8888")]:
            connect.reset_mock()
            system.getenv.return_value = ci
            proxies.return_value = {"https": proxy}
            transport.https(host, 6)
            connect.assert_called_once_with(host, timeout=6)
            connect.return_value.set_tunnel.assert_not_called()
