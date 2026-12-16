import unittest
from unittest.mock import patch
from io import BytesIO
import json
from scripts.google_readonly import callback, refresh, SCOPES


class Consent(unittest.TestCase):
    def test_state(self):
        self.assertIsNone(callback("/?state=bad&code=x","ok"))
        self.assertIsNone(callback("/?state=ok&code=a&code=b","ok"))
        self.assertEqual(callback("/?state=ok&code=a","ok"),"a")

    def test_isolation(self):
        for source in ("merchant","analytics","pinterest"):
            with self.assertRaises(ValueError):
                refresh(source,{"source":"search"})

    @patch("scripts.google_readonly.https")
    def test_scope(self, conn):
        config=dict(source="search",client_id="id",client_secret="fake",refresh_token="fake")
        for scope in ("",SCOPES["analytics"],SCOPES["search"]+" extra",SCOPES["search"]):
            response=BytesIO(json.dumps(dict(scope=scope,access_token="test")).encode())
            response.status=200
            conn.return_value.getresponse.return_value=response
            if scope==SCOPES["search"]:
                self.assertEqual(refresh("search",config),"test")
            else:
                with self.assertRaises(ValueError):
                    refresh("search",config)
