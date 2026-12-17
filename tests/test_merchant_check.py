from unittest import TestCase
from unittest.mock import patch
from io import BytesIO
from scripts.merchant_check import check


class MerchantCheck(TestCase):
    @patch("scripts.merchant_check.https")
    @patch("scripts.merchant_check._desktop")
    def test_preflight(self, auth, connect):
        client = {"project_id": "letletter-operations-hub"}
        with self.assertRaises(ValueError):
            check(client, "123:registerGcp")
        auth.assert_not_called()
        auth.return_value = {"access_token":"fake"}
        for status, body, expected in [
            (200,b'{"name":"accounts/123"}',"ACCOUNT_READ_OK"),
            (401,b'{"error":{"message":"GCP project is not registered"}}',"PROJECT_NOT_REGISTERED"),
            (401,b'{}',"ACCESS_UNCONFIRMED"),
            (403,b'{}',"ACCESS_UNCONFIRMED")]:
            response = BytesIO(body)
            response.status = status
            connect.return_value.getresponse.return_value = response
            self.assertEqual(check(client,"123"), expected)
            self.assertEqual(auth.call_args.args[-1], "online")
            self.assertEqual(connect.return_value.request.call_args.args, ("GET","/accounts/v1/accounts/123"))
