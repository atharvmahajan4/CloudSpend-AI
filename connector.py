"""Private CloudSpend runner. No cloud keys or SMTP passwords go to the website."""
import argparse
from datetime import date
from email.message import EmailMessage
import json
import os
from pathlib import Path
import smtplib
import time
import sys
import ssl
from urllib.request import Request, HTTPRedirectHandler, build_opener
from integrations import collect

ENDPOINT = 'https://cloudspend-atharv-29.honestbluebell64.chatgpt.site/connector'


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def call(scope, body):
    token = os.environ['CLOUDSPEND_' + scope.upper() + '_TOKEN'].strip()
    req = Request(ENDPOINT, json.dumps(body, ensure_ascii=False).encode(),
                  {'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json'})
    with build_opener(NoRedirect).open(req, timeout=40) as res:
        return json.load(res)


def gather(names, source=collect):
    batches = [source(name) for name in dict.fromkeys(names)]
    if len({v['currency'] for v in batches}) != 1:
        raise ValueError('Choose providers with the same billing currency')
    return {'currency': batches[0]['currency'], 'lines': [r for v in batches for r in v['lines']]}


def reminders(data, today):
    lines = []
    for app, renewal in data['renewals']:
        days = (date.fromisoformat(renewal) - today).days
        if days in (30, 15, 7, 1, 0):
            lines.append(f'{app} renews on {renewal} ({days} days). Review unused seats.')
    budget = data.get('budget', 0)
    amount = data.get('total', 0)
    if budget > 0 and amount >= .8 * budget:
        lines.append(f"Latest imported month {data['latest']}: {data['currency']} {amount:.2f} "
                     f"of {budget:.2f} budget ({amount / budget:.1%}).")
    return lines


def send(lines):
    message = EmailMessage()
    message['Subject'] = 'CloudSpend | Renewal and budget review'
    message['From'] = os.environ['SMTP_USER']
    message['To'] = os.environ['ALERT_RECIPIENT']
    message.set_content('\n'.join(lines))
    with smtplib.SMTP_SSL(os.environ['SMTP_HOST'], 465, timeout=30,
                          context=ssl.create_default_context()) as smtp:
        smtp.login(os.environ['SMTP_USER'], os.environ['SMTP_PASSWORD'])
        smtp.send_message(message)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--providers', nargs='+', choices=['AWS', 'Azure', 'GCP'])
    parser.add_argument('--alerts', action='store_true')
    parser.add_argument('--send', action='store_true')
    parser.add_argument('--watch', action='store_true', help='Keep the alerts process running and check hourly')
    parser.add_argument('--accept-query-costs', action='store_true')
    args = parser.parse_args()
    if args.providers and not args.accept_query_costs:
        parser.error('Cloud API charges may apply. Review before using --accept-query-costs.')
    if not (args.alerts or args.providers) or (args.send and not args.alerts):
        parser.error('Use --alerts for a preview or --providers for billing.')
    if args.watch:
        if not args.alerts or not args.send or args.providers:
            parser.error('--watch requires --alerts --send without billing queries.')
        while True:
            try:
                run_alerts(True)
            except Exception as exc:
                print('Email check failed:', type(exc).__name__, file=sys.stderr, flush=True)
            time.sleep(3600)
    if args.alerts:
        run_alerts(args.send)
    if args.providers:
        result = call('billing', {'action': 'stage', 'billing': gather(args.providers)})
        print(result['staged'], 'lines awaiting review in Settings → Connections.')


def run_alerts(deliver):
    today = date.today()
    lines = reminders(call('alerts', {'action': 'digest'}), today)
    if not deliver:
        print('\n'.join(lines) or 'No alerts due.')
    elif lines:
        folder = Path.home() / '.cloudspend'
        folder.mkdir(mode=0o700, exist_ok=True)
        marker = folder / ('sent-' + today.isoformat())
        try:
            marker.touch(mode=0o600, exist_ok=False)
        except FileExistsError:
            print('Already sent today.')
        else:
            try:
                send(lines)
            except Exception:
                marker.unlink()
                raise


if __name__ == '__main__':
    main()
