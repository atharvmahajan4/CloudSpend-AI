"""Send a budget digest from a CloudSpend CSV only with explicit --send."""
import argparse
import csv
from decimal import Decimal
from email.message import EmailMessage
from pathlib import Path
import os
import smtplib
import ssl
import re


def digest(rows, budget, currency):
    totals = {}
    seen=set()
    for row in rows:
        month=row["month"]
        key=(month,row["provider"].strip().casefold(),row["service"].strip().casefold())
        if key in seen or not re.fullmatch(r"20\d\d-(0[1-9]|1[0-2])",month):
            raise ValueError("Duplicate or invalid month")
        seen.add(key)
        cost=Decimal(row["cost"])
        if not cost.is_finite():
            raise ValueError("Invalid cost")
        totals[month]=totals.get(month,Decimal(0))+cost
    if not totals or not budget.is_finite() or budget<=0:
        raise ValueError("Need a positive budget and at least one bill")
    latest=max(totals)
    amount=totals[latest]
    return amount>budget, f"{latest} spend {currency} {amount:.2f} against budget {currency} {budget:.2f}"


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("csv",type=Path)
    parser.add_argument("--budget",type=Decimal,required=True)
    parser.add_argument("--currency",choices=["USD","INR","EUR","GBP"],required=True)
    parser.add_argument("--send",action="store_true")
    args=parser.parse_args()
    with args.csv.open(encoding="utf-8-sig",newline="") as file:
        exceeded,summary=digest(csv.DictReader(file),args.budget,args.currency)
    print(summary)
    if args.send and exceeded:
        msg=EmailMessage()
        msg["Subject"]="CloudSpend budget exceeded"
        msg["From"]=os.environ["SMTP_USER"]
        msg["To"]=os.environ["ALERT_RECIPIENT"]
        msg.set_content(summary)
        with smtplib.SMTP_SSL(os.environ["SMTP_HOST"],465,timeout=20,context=ssl.create_default_context()) as smtp:
            smtp.login(os.environ["SMTP_USER"],os.environ["SMTP_PASSWORD"])
            smtp.send_message(msg)
