# CloudSpend AI

CloudSpend AI helps teams review software spend, inactive licenses and upcoming renewals. It uses the seat counts you provide. Cloud provider integrations, forecasting and AI recommendations are planned.

## Try it locally

Run the FastAPI commands below or serve the browser-only dashboard with `python -m http.server 8000 --directory dist`. Open http://localhost:8000 and select **Import CSV** to download the template. Use **Export CSV** before replacing your data.

For example, 10 paid seats with 6 active at ₹200 per seat cost ₹2,000 per month. The four unused seats represent ₹800 in potential monthly savings, subject to contract terms.

## Architecture

- Browser dashboard for subscription editing, utilization charts and renewal tracking
- Optional Python API for independent decimal cost validation
- Cloudflare Worker and Neon PostgreSQL for shared workspaces, role checks and versioned updates

The private hosted instance requires site access. Use Node.js 24 to run the tests and build the Worker. The generated bundle is excluded from source control.

Hosted dashboard uses browser storage. Export before changing devices. CSV import supports simple unquoted fields only. Active seats are supplied by the operator. Estimates exclude contract commitments, taxes and volume discounts.

## Local full stack
From the repository root with Python 3.11+ run
```
python -m pip install -r requirements.txt
python -m uvicorn backend:app
```
Open http://127.0.0.1:8000 and see /docs for the API. The local dashboard posts rows to the same-origin analysis endpoint for a decimal arithmetic cross-check. No database or authentication yet. Keep bound to localhost.
Run node test.cjs for CSV and cost tests.

## Hosted mode
Run node build.cjs to embed the dashboard and accounts in the Worker. Apply schema.sql once to an empty Neon database. Configure DATABASE_URL as a server secret. Run node check.mjs for mocked database authorization tests. Hosted sessions expire after 12 hours. Store the one-time displayed login key securely. Access requires the site owner's private access as well. No email delivery, password recovery or MFA.
