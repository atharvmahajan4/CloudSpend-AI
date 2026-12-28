"""Optional local cloud connectors. Credentials stay with the provider CLIs."""
from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal
import json
import os
import re
import subprocess
from urllib.parse import urlsplit

from aws_export import export_months, request


def cli(args):
    return json.loads(subprocess.check_output(args, timeout=90, stderr=subprocess.DEVNULL))


def azure(subscription, run=cli):
    if not re.fullmatch(r"[0-9a-fA-F-]{36}", subscription):
        raise ValueError("Set AZURE_SUBSCRIPTION_ID")
    url = ("https://management.azure.com/subscriptions/" + subscription +
           "/providers/Microsoft.CostManagement/query?api-version=2023-03-01")
    end = date.today().replace(day=1)
    start = (end - timedelta(days=1)).replace(day=1)
    for _ in range(5):
        start = (start - timedelta(days=1)).replace(day=1)
    query = {"type": "ActualCost", "timeframe": "Custom",
             "timePeriod": {"from": str(start)+"T00:00:00Z",
                            "to": str(end-timedelta(days=1))+"T23:59:59Z"},
             "dataset": {"granularity": "Daily",
                         "aggregation": {"total": {"name": "PreTaxCost", "function": "Sum"}},
                         "grouping": [{"type": "Dimension", "name": "ServiceName"}]}}
    result = []
    seen = set()
    while url:
        parsed = urlsplit(url)
        if parsed.scheme != "https" or parsed.netloc != "management.azure.com" or url in seen:
            raise ValueError("Invalid pagination")
        seen.add(url)
        page = run(["az", "rest", "--method", "post", "--url", url,
                    "--body", json.dumps(query), "--output", "json"])["properties"]
        names = [x["name"] for x in page["columns"]]
        for row in page["rows"]:
            data = dict(zip(names, row))
            day = str(data["UsageDate"])
            result.append((day[:4]+"-"+day[4:6], "Azure", data["ServiceName"] or "Other",
                           data["PreTaxCost"], data["Currency"]))
        url = page.get("nextLink")
    return result


def gcp(table, run=cli):
    if not re.fullmatch(r"[a-z][a-z0-9-]+\.[A-Za-z0-9_]+\.[A-Za-z0-9_]+", table):
        raise ValueError("Set GCP_BILLING_TABLE to project.dataset.table")
    query = f"""SELECT FORMAT_TIMESTAMP('%Y-%m',usage_start_time) AS month,
      service.description AS service, currency,
      SUM(cost + IFNULL((SELECT SUM(c.amount) FROM UNNEST(credits) c),0)) AS amount
      FROM `{table}`
      WHERE usage_start_time >= TIMESTAMP(DATE_SUB(DATE_TRUNC(CURRENT_DATE(),MONTH), INTERVAL 6 MONTH))
      AND usage_start_time < TIMESTAMP(DATE_TRUNC(CURRENT_DATE(),MONTH))
      GROUP BY 1,2,3 ORDER BY 1,2"""
    rows = run(["bq", "query", "--format=json", "--use_legacy_sql=false",
                "--maximum_bytes_billed=1000000000", "--max_rows=5001", query])
    if len(rows)>5000:
        raise ValueError("Too many billing rows")
    return [(r["month"], "GCP", r["service"], r["amount"], r["currency"]) for r in rows]


def collect(provider):
    if provider == "AWS":
        rows = [(*r, "USD") for r in export_months(6, request)]
    elif provider == "Azure":
        rows = azure(os.environ.get("AZURE_SUBSCRIPTION_ID", ""))
    elif provider == "GCP":
        rows = gcp(os.environ.get("GCP_BILLING_TABLE", ""))
    else:
        raise ValueError("Unknown provider")
    currencies = {r[-1] for r in rows}
    if len(currencies)!=1:
        raise ValueError("Expected one currency and at least one charge")
    grouped = defaultdict(Decimal)
    for month, vendor, service, amount, _ in rows:
        grouped[(month, vendor, service.replace(",", " ").replace('"', ""))] += Decimal(str(amount))
    return {"currency": currencies.pop(), "lines": [[*k, float(round(v,2))] for k,v in sorted(grouped.items())]}
