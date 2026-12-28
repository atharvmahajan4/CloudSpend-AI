from datetime import date
from unittest import TestCase
from connector import gather, reminders


class TestRunner(TestCase):
    def test_digest(self):
        items = dict(renewals=[['A','2027-01-08'],['B','2027-01-09']], budget=100,
                     total=90, latest='2026-12', currency='INR')
        lines = reminders(items, date(2027,1,1))
        self.assertEqual(len(lines), 2)
        self.assertIn('7 days', lines[0])
        self.assertIn('90.0%', lines[1])
        self.assertEqual(reminders(dict(renewals=[]), date.today()), [])

    def test_currency(self):
        with self.assertRaises(ValueError):
            gather(['Azure','AWS'], lambda p: {'currency':p})
