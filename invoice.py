"""Local text PDF invoice review. Extract candidate totals without uploading documents."""
import argparse
import csv
import re
import subprocess
from pathlib import Path


def extract(text):
    matches = re.findall(
        r"(?im)^\s*(?:grand total|amount due|invoice total|total due|total)\s*[:\-]?\s*"
        r"(USD|EUR|GBP|INR|₹|\$|€|£)\s*([0-9,]+(?:\.\d{1,2})?)[ \t]*$",
        text,
    )
    codes = {"₹": "INR", "$": "USD", "€": "EUR", "£": "GBP"}
    candidates = {(codes.get(c, c.upper()), n.replace(",", "")) for c, n in matches}
    return next(iter(candidates)) if len(candidates) == 1 else ("", "")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("files", nargs="+", type=Path)
    args = parser.parse_args()
    with open("invoice-review.csv", "x", newline="", encoding="utf8") as dest:
        writer = csv.writer(dest)
        writer.writerow(["document", "currency", "candidate_total", "status"])
        for path in args.files:
            try:
                text = subprocess.check_output(["pdftotext", "-layout", str(path.resolve()), "-"],
                                               timeout=20).decode("utf8")
                currency, amount = extract(text)
            except (OSError, subprocess.SubprocessError, UnicodeError):
                currency, amount = "", ""
            writer.writerow(["PDF " + path.name, currency, amount,
                             "verify" if amount else "manual review required"])
