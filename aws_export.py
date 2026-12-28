"""Export completed months from AWS Cost Explorer via the local AWS CLI."""
import argparse
import csv
import json
import subprocess
import sys
from datetime import datetime, timezone
from decimal import Decimal


def period(count):
    end = datetime.now(timezone.utc).date().replace(day=1)
    year, month = divmod(end.year * 12 + end.month - 1 - count, 12)
    return f"Start={year:04d}-{month+1:02d}-01,End={end}"


def export_months(months, request):
    charges = {}
    token = None
    while True:
        result = request(months, token)
        for data in result["ResultsByTime"]:
            month = data["TimePeriod"]["Start"][:7]
            for group in data["Groups"]:
                metric = group["Metrics"]["UnblendedCost"]
                if metric["Unit"] != "USD":
                    raise ValueError("Only USD exports are supported")
                service = group["Keys"][0].replace(",", " ").replace('"', "")
                k = (month, "AWS", service)
                charges[k] = charges.get(k, Decimal(0)) + Decimal(metric["Amount"])
        token = result.get("NextPageToken")
        if not token:
            return [(*k, f"{v:.2f}") for k, v in sorted(charges.items())]


def request(months, token):
    args = ["aws", "ce", "get-cost-and-usage", "--time-period", period(months),
            "--granularity", "MONTHLY", "--metrics", "UnblendedCost",
            "--group-by", "Type=DIMENSION,Key=SERVICE", "--region", "us-east-1",
            "--output", "json", "--no-cli-pager"]
    if token:
        args.extend(["--next-page-token", token])
    return json.loads(subprocess.check_output(args,timeout=90))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--months", type=int, choices=range(1, 13), default=6)
    args = parser.parse_args()
    data = export_months(args.months, request)
    if not data:
        sys.exit("No charges returned")
    with open("aws-bills.csv", "x", newline="", encoding="utf-8") as dest:
        writer = csv.writer(dest)
        writer.writerow(["month", "provider", "service", "cost"])
        writer.writerows(data)
