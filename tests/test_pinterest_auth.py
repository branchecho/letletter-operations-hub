import json
import unittest
from io import BytesIO
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit
from scripts.pinterest_auth import SCOPES, REDIRECT, callback, consent_url, exchange


class PinterestAuth(unittest.TestCase):
    def test_consent(self):
        args = parse_qs(urlsplit(consent_url("app", "nonce")).query)
        self.assertEqual(args["redirect_uri"], [REDIRECT])
        self.assertEqual(set(args["scope"][0].split(",")), {"pins:read", "boards:read", "user_accounts:read"})

    def test_callback(self):
        target = urlsplit(REDIRECT)
        path = target.path + "?code=abc&state=nonce"
        self.assertEqual(callback(target.netloc, path, "nonce"), "abc")
        self.assertIsNone(callback(target.netloc, path, "other"))
        self.assertIsNone(callback("example.invalid", path, "nonce"))
        self.assertIsNone(callback(target.netloc, path + "&code=extra", "nonce"))

    @patch("scripts.pinterest_auth.https")
    def test_exchange(self, https):
        scope = " ".join(SCOPES)
        for value in (scope, scope + " ads:read", "pins:read"):
            response = BytesIO(json.dumps(dict(access_token="test",refresh_token="next",expires_in=3600,scope=value)).encode())
            response.status = 200
            https.return_value.getresponse.return_value = response
            if value == scope:
                self.assertEqual(exchange("app","fake",refresh_token="previous")["refresh_token"],"next")
            else:
                with self.assertRaisesRegex(ValueError, "SCOPE"):
                    exchange("app","fake",code="code")

class PinterestReads(unittest.TestCase):
    def test_restrict_paths(self):
        from scripts.channels import API
        api=API("pinterest","fixture",[])
        for path,body in [("v5/ads",None),("v5/pins",{}),("v5/catalogs",None)]:
            with self.assertRaisesRegex(ValueError,"PINTEREST_PATH"):
                api(path,body)

    @patch.dict("os.environ",{"PINTEREST_OAUTH_JSON":json.dumps(dict(client_id="fixture",client_secret="test",encryption_key="test"))})
    @patch("scripts.pinterest_store.access")
    def test_verify_only(self,exchange):
        from scripts.channels import verify_access,authorized_api
        exchange.return_value="access"
        api=authorized_api("pinterest",verify=True)
        self.assertEqual(api.token,"access")
        calls=[]
        def read(path):
            calls.append(path)
            return {"username":"fixture","items":[]}
        verify_access("pinterest","",read)
        self.assertEqual(calls,["v5/user_account","v5/boards?page_size=1","v5/pins?page_size=1"])

    @patch("scripts.pinterest_store.exchange")
    def test_rotation(self,exchange):
        from cryptography.fernet import Fernet
        from scripts.pinterest_store import access
        from unittest.mock import MagicMock
        key=Fernet.generate_key()
        cipher=Fernet(key)
        db=MagicMock()
        db.execute.return_value.fetchone.return_value=(cipher.encrypt(b"old").decode(),)
        db.execute.return_value.rowcount=1
        exchange.return_value={"refresh_token":"new","access_token":"short"}
        config=dict(client_id="id",client_secret="test",encryption_key=key.decode())
        self.assertEqual(access(db,config),"short")
        exchange.assert_called_once_with("id","test",refresh_token="old")
        self.assertEqual(cipher.decrypt(db.execute.call_args.args[1][0].encode()),b"new")
        db.execute.return_value.rowcount=0
        with self.assertRaisesRegex(RuntimeError,"ROTATION"):
            access(db,config)
