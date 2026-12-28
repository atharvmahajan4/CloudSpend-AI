import unittest
from aws_export import export_months
from invoice import extract


class ImportTests(unittest.TestCase):
    def test_total(self):
        self.assertEqual(extract("Grand total: ₹1,499.00"), ("INR", "1499.00"))
        self.assertEqual(extract("Total: USD 2\nAmount due USD 1"), ("", ""))

    def test_aws(self):
        def request(months, token):
            group = {"Keys": ["EC2"], "Metrics": {"UnblendedCost": {"Unit": "USD", "Amount": "3.25"}}}
            return {"ResultsByTime": [{"TimePeriod": {"Start": "2026-01-01"}, "Groups": [group]}],
                    "NextPageToken": None if token else "more"}
        self.assertEqual(export_months(2, request), [("2026-01", "AWS", "EC2", "6.50")])
