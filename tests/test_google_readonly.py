import unittest
from unittest.mock import patch
from io import BytesIO
import json
from scripts.google_readonly import callback, refresh, SCOPES
from scripts.channels import API, main, authorized_api, verify_access
from unittest.mock import Mock
import os


class Consent(unittest.TestCase):
    @patch("scripts.google_readonly.exchange")
    def test_expiration(self, exchange):
        cfg=dict(source="search", client_id="x",client_secret="x",refresh_token="x")
        exchange.return_value=dict(access_token="ok",expires_in=3599,refresh_token_expires_in=600000)
        self.assertEqual(refresh("search",cfg),"ok")
        with self.assertRaisesRegex(ValueError,"TIME_LIMITED"):
            refresh("search",cfg,require_long_term=True)
        del exchange.return_value["refresh_token_expires_in"]
        self.assertEqual(refresh("search",cfg,require_long_term=True),"ok")

    @patch.dict(os.environ,dict(CHANNEL="search",VERIFY_ONLY="true",RESOURCE_ID="sc-domain:letletter.com"),clear=True)
    @patch("scripts.channels.authorized_api")
    def test_probe_without_database(self, authorize):
        authorize.return_value.return_value={"permissionLevel":"siteRestrictedUser"}
        main()
        authorize.assert_called_once_with("search",verify=True)
        self.assertEqual(authorize.return_value.call_count,2)

    @patch.dict(os.environ,dict(CHANNEL_TOKEN="x",GOOGLE_AUTH_MODE="oauth"),clear=True)
    def test_merchant_isolation(self):
        with self.assertRaisesRegex(ValueError,"WIF"):
            authorized_api("merchant")
        with self.assertRaisesRegex(ValueError,"MERCHANT_PATH"):
            API("merchant","x",[])("accounts/v1/accounts/1/users")

    def test_merchant_probe(self):
        api=Mock(return_value={"name":"accounts/1"})
        api.pages.return_value=[]
        verify_access("merchant","1",api)
        self.assertIn("ORGANIC",api.pages.call_args.args[2]["query"])
        api.pages.side_effect=RuntimeError("DENIED")
        with self.assertRaises(RuntimeError):
            verify_access("merchant","1",api)
        with self.assertRaises(ValueError):
            verify_access("merchant","2",api)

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
