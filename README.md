# CloudSpend AI

**Cloud FinOps & SaaS license intelligence | Cost analysis · Multi-tenant workspace**

CloudSpend AI brings imported cloud charges, license usage and renewal dates into a unified FinOps dashboard. It distinguishes measured spending from potential savings and supports controlled, read-only billing imports.

[Hosted application](https://cloudspend-ai-atharv.onrender.com/) · [Service status](https://cloudspend-ai-atharv.onrender.com/health) · [Local walkthrough](#try-the-dashboard) · [Architecture](#hosted-architecture) · [Verification](#verification)

## Engineering highlights

- Cloud cost breakdown by provider, service and month, plus budget comparisons and trend estimates.
- SaaS seat utilization, renewal tracking and potential savings calculations.
- Role-based shared workspaces, optimistic revision checks and snapshot restoration.
- Optional read-only AWS, Azure and Google Cloud billing imports via a private runner.
- Offline/local dashboard and testable server-side analysis; optional AI explanations.

**Stack:** Node.js · JavaScript · Python · FastAPI · PostgreSQL/Neon · Docker · GitHub Actions

**Review note:** Forecasts are estimates, not guaranteed savings. The hosted workspace may require sign-in; local sample data is available separately.

[Open CloudSpend AI](https://cloudspend-ai-atharv.onrender.com/) · [Check server status](https://cloudspend-ai-atharv.onrender.com/health)

If Render shows “Application loading”, leave the tab open while the server starts. Once the status page shows `ok`, reopen the app to sign in with Google.

A FinOps dashboard for reviewing SaaS seats and monthly cloud charges. It separates estimated savings from actual spending and runs without a paid API.

## Try the dashboard

Run `python -m http.server 8000 --directory dist` from the project root and open http://localhost:8000. The hosted team instance is private. The local dashboard uses browser storage and works without an account.

1. Open **Cloud costs → View sample**. June shows $906 against an $850 monthly budget. Select AWS to see $646. Choose a month for its service breakdown.
2. Open **Explore costs** to inspect changes by service. These answers are computed locally from preset questions.
3. Open **Savings** and move the slider to compare estimated annual savings. Review renewal dates before changing licenses.
4. Import your own data using the templates. Each import replaces that dataset after review. Export a backup first. Print the selected view to save a PDF.

## Data contracts

| Dataset | CSV header | Example row |
| --- | --- | --- |
| Licenses | app,paid,active,price,renew | GitHub,10,6,200,2027-01-01 |
| Cloud | month,provider,service,cost | 2026-06,AWS,EC2,520 |

License price is INR per seat per month. Four unused seats at ₹200 represent ₹800 potential monthly savings before contract terms. Counts are supplied by the operator. Use simple CSV fields without embedded commas. The import limit is 500 KB.

Choose one currency per cloud history (USD, EUR, GBP or INR). No FX conversion is performed. Aggregate to one row per month/provider/service. Negative charges count as credits. The dashboard flags increases of at least 25% from a positive charge in the previous calendar month. It fits a least-squares line to the last 3–6 consecutive monthly totals. Incomplete months, one-off charges and seasonality can distort predictions. No training accuracy is claimed.

## Local tools

- **AWS export** — With your own configured AWS CLI and Cost Explorer read access, run `python aws_export.py --months 6`. This calls AWS and may incur API fees. Import aws-bills.csv in USD. It groups unblended costs by service for completed months. Never commit credentials or billing reports.
- **Invoice review** — Install Poppler's pdftotext locally and run `python invoice.py bill.pdf`. Review invoice-review.csv manually. Only labeled text totals are supported. Scans, unknown currencies and conflicting totals need manual entry. The script assumes $ is USD.
- **FastAPI** — With Python 3.12 run `python -m pip install -r requirements.txt`, then `python -m uvicorn backend:app`. The same-origin /api/v1/analyze endpoint checks seat totals using decimal arithmetic. See /docs. Keep this unauthenticated mode on localhost.
- **Docker** — Build with `docker build -t cloudspend .` and run `docker run --rm -p 127.0.0.1:8000:8000 cloudspend` for local FastAPI mode.

## Hosted architecture

Node 24 runs `node build.cjs` to generate dist/server/index.js from the UI, accounts.html and worker.mjs. The Worker serves both dashboard and team API. Apply schema.sql once to an empty Neon PostgreSQL database, then migrations/002.sql. Existing v1 databases need only the migration. Configure DATABASE_URL as a server secret. Retain an outer private access gate. The build bundles the UI without credentials.

Owner, Editor and Viewer share company records. Only owners issue single-use invite codes (24 hours). Viewers cannot write. Session cookies expire after 12 hours. Save the generated login key securely. Save the separate one-use recovery key. Using it issues two new keys and invalidates prior sessions. Existing users can open Team → Replace recovery key and provide their current login key. Owners can inspect or restore the last 20 revisions under Team → Version history. Restores cover both datasets, leave team members unchanged and create a new revision. Keep independent backups. Optimistic revision checks prevent stale updates. Local history is never synced automatically.

## Optional local integrations

Run these from a trusted workstation with only the relevant read permissions. The local API binds to localhost. These optional features are disabled on the private hosted Worker. None of the cloud CLI profiles belong in this repository.

| Feature | Local setup |
| --- | --- |
| AWS | Configure the AWS CLI with Cost Explorer read access. |
| Azure | Sign in through Azure CLI and set AZURE_SUBSCRIPTION_ID. The importer uses daily pretax actual costs, grouped by service. |
| Google Cloud | Configure bq with permission to query the billing export. Set GCP_BILLING_TABLE to project.dataset.table. Queries have a 1 GB billed-bytes limit. |
| Local language model | Start Ollama and set OLLAMA_MODEL to an installed model tag. Ask local AI sends a question and numerical summaries to the local model. Check model answers against the dashboard. |
| Budget email | Run the preview command below. Delivery requires an explicit --send flag and SMTP_HOST, SMTP_USER, SMTP_PASSWORD and ALERT_RECIPIENT in the environment. The client uses SMTP over TLS on port 465. It sends only when over budget. |

Example Windows PowerShell session for AWS only

```powershell
$env:CLOUDSPEND_PROVIDERS = "AWS"
python -m uvicorn backend:app --host 127.0.0.1 --port 8000
```

Use a comma-separated list such as AWS,Azure,GCP to enable multiple connectors. Select Sync in the local UI. Each request may incur provider costs. Inspect totals before replacing overlapping months. The dashboard keeps other providers and rejects currency conflicts. These are manual imports for six completed months. Invoice discounts, credits and tax treatments differ by provider.

```sh
python notify.py aws-bills.csv --budget 850 --currency USD
```

## Verification

Use Python 3.12 and Node.js 24. For the API tests install httpx alongside requirements.txt.

```sh
node build.cjs
node test.cjs
node finance.test.cjs
node check.mjs
node auth.test.mjs
python -m unittest test_tools test_api
```

The worker tests simulate the Neon HTTP response. The SQL integration test in dbcheck.sql exercises owner writes, viewer restrictions, conflicts, expiration and restore in PostgreSQL. It rolls its fixtures back. CI includes a separate database service, Docker build and health probe. /health reports process availability only.

## Deployment limits

Keep the hosted installation private. Before granting additional access, verify end-to-end login and logout behind the hosting gate, test a disposable workspace, confirm backup retention and run the CI jobs. The private hosting gate and team invite are separate. Generated keys are the only application sign-in method. There is no Google OAuth or second factor. Cloud resource shutdown and automated remediation are intentionally disabled. The integrations use simulated provider responses in tests.

## Optional Google sign-in gate

Apply migrations/003.sql after migration 002. Register the exact HTTPS origin under Authorized JavaScript origins for a Google OAuth Web application. Set GOOGLE_CLIENT_ID on the Worker and redeploy. No Google client secret is used. With this setting, Google verification is required before loading dashboard assets and the old key-only sign-in routes are disabled. Link an existing membership once using its CloudSpend login key, join by invite, or create an isolated workspace. Each Google identity can link to one membership.

Keep outer hosting restrictions until the Google flow is verified. Never remove the client ID while hosting is public, since the unconfigured build retains the private deployment's original key-based login. Run node build.cjs and node google.test.mjs for offline tests using a temporary signing key and simulated responses.

## Workspace update · December 2026

The [hosted dashboard](https://cloudspend-ai-atharv.onrender.com) opens Google sign-in before serving protected workspace assets. Use a separate test workspace for invitation and recovery exercises.

- The spend chart splits active and inactive seats. Estimated savings depend on contract terms. Confirmed amounts, provider budgets, renewal flags, manually supplied FX rates and display settings are browser preferences. These do not update vendor contracts.
- Reports exports six Excel sheets or an image-based A4 PDF. Cloud preview bills are excluded from workspace reports. The cloud tab can separately export the selected provider. Snapshot JSON is sensitive and should be stored privately.
- Cost assistant uses local rules and optional browser LanguageModel explanations only where a local model is already available and enabled. Imported totals cannot establish idle resources. Forecasts are historical linear trends.
- Owners can change viewer/editor roles, draft invitations, inspect snapshot differences and recover a missing app. Calendar files use display alarms, not server-sent email.
- Test with node dashboard.test.cjs, node finance.test.cjs, node test.cjs, node build.cjs, node google.test.mjs, node auth.test.mjs, node check.mjs, and python -m unittest test_api test_tools.

## Connection setup

For self-hosting apply migrations/004.sql after 003. The hosted installation already has this table. Settings → Connections is available to workspace owners. Use one runner per OS user and workspace. Store secrets in a private environment or a secret manager, never in this repository. Do not paste codes into chat.

### Billing
1. On your own machine, authenticate the relevant cloud CLI and configure the read-only billing source listed above. Only the runner uses cloud account credentials.
2. Generate the billing token and set CLOUDSPEND_BILLING_TOKEN on the runner. It expires after 30 days. Revoke or rotate it under Connections.
3. After reviewing cloud query costs, run `python connector.py --providers AWS --accept-query-costs`. Choose AWS, Azure or GCP, or list providers together if their currency matches. Run monthly after finalization using your scheduler. Each batch replaces only the pending preview.
4. In Connections open Review import. Applying replaces matching provider months and preserves other months. Reapplying the same batch replaces those months again. Download a backup before importing.

### Reminder emails
Create an alerts token and set CLOUDSPEND_ALERTS_TOKEN on a private runner. Run `python connector.py --alerts` to preview. For delivery configure SMTP_HOST, SMTP_USER, SMTP_PASSWORD and ALERT_RECIPIENT. Use a verified sender with SMTP over TLS on port 465. The recipient will receive subscription names, dates and latest budget amounts. Review the recipient and authorize sending before enabling --send.

Use `python connector.py --alerts --send` as a daily scheduled command (Windows Task Scheduler or cron). The runner uses the machine's local date. A single digest is sent on renewal days and 30/15/7/1 days before, or when the latest imported spend reaches 80% of budget. It may repeat a budget warning on subsequent days until a newer bill is imported. The runner needs network access and its environment at run time. Rotate tokens within 30 days. There is no mail service running in the browser.

### Cloud assistant and currency
The owner can configure the hosted worker with AI_TEAM_ID from Connections, NEON_AI_GATEWAY_TOKEN as a secret, and NEON_AI_MODEL using an enabled chat model on the configured Neon branch. Forks must update the branch URL in worker.mjs. Model inference uses credits. The optional checkbox shares the submitted question and up to 2,400 characters from the rendered evidence with the gateway. All signed-in members of the configured team share a 25-request allowance per 24 hours. Local analysis remains available independently.

Cloud costs → Currency comparison → Fetch latest rate requests a dated Frankfurter reference rate. Rates are cached for up to one hour and are not streaming quotes. Only currency codes are requested. Historical bars are compared at this one reference rate. Exports preserve the original currency.

For continuous monitoring on an always-on private host, run `python connector.py --alerts --send --watch`. This checks hourly with a local once-per-day delivery marker. Stop with Ctrl+C.
