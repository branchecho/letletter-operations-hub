from datetime import datetime, timezone
from unittest import TestCase
from unittest.mock import Mock, patch
from scripts.channels import collected_this_morning, run


class Schedule(TestCase):
    def test_boundary(self):
        db = Mock()
        db.execute.return_value.fetchone.return_value = (False,)
        for hour, expected in [(22, 15), (23, 16)]:
            self.assertFalse(collected_this_morning(db, "merchant", datetime(2026,12,16,hour,23,tzinfo=timezone.utc)))
            source, cutoff, end = db.execute.call_args.args[1]
            self.assertEqual(end.isoformat(),"2026-12-16")
            self.assertEqual(source, "merchant")
            self.assertEqual(cutoff.astimezone(timezone.utc), datetime(2026,12,expected,23,tzinfo=timezone.utc))

    @patch.dict("os.environ", SCHEDULED_SYNC="true")
    def test_no_duplicate(self):
        db = Mock()
        db.execute.return_value.fetchone.return_value = (True,)
        api = Mock()
        run(db, "merchant", "1", api)
        self.assertEqual(db.execute.call_count, 1)
        api.assert_not_called()
