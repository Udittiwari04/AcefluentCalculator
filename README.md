# AceFluent Pricing Calculator

An internal calculator for pricing AceFluent seats for colleges. It shows, per student, the price, the cloud cost, the company spending and the profit, and lets you change every input.

It is a single static web page. There is no build step, no server, no database and no dependencies.

## Contents

| Path | What it is |
|---|---|
| `index.html` | The whole calculator: layout, styles and logic in one file |
| `docs/AceFluent_Pricing_Fact_Sheet.pdf` | 4-page fact sheet explaining the prices and margins (full-company figures) |

## Run it locally

Double-click `index.html`, or open it in any browser. It works offline, except for the Google Fonts it loads (it falls back to system fonts when offline).

## Deploy it

Any static host works. Upload `index.html` (and `docs/` if you want the PDF online).

- **Netlify:** drag the folder onto app.netlify.com/drop.
- **Vercel:** `npx vercel` inside this folder.
- **GitHub Pages:** push this folder to a repository and turn on Pages for the `main` branch.
- **AWS S3 + CloudFront:** upload to a bucket and serve through CloudFront, like the AceFluent frontend.

The page includes `noindex` so search engines do not list it. It contains internal cost and margin figures, so put it behind a password or private link (for example Netlify password protection or CloudFront signed URLs) rather than leaving it public.

## What you can change on the page

- Plan: Starter, Standard, Premium, or Custom (build your own quotas)
- Students at the college: 50 to 10,000 (type, slider or quick buttons)
- Market offer: pilot college (−40%), launch offer (−20%) or list price
- Company spending: Full company, Founder-led start, Cloud cost only, or Custom, plus an on/off switch for each cost
- College pays each semester or yearly upfront; figures per semester or per year
- Every company-spending amount, the target profit and the yearly discount

Changes are not saved. Reloading the page returns to the starting values.

## Where the numbers come from

All constants are at the top of the `<script>` block in `index.html`:

| Constant | Meaning |
|---|---|
| `FX` | Exchange rate, rupees per dollar (85) |
| `RETRY` | Allowance for AI retries (1.08 = 8%) |
| `BUF` | Safety buffer on server cost (1.15 = 15%) |
| `M` | Months billed per semester (6) |
| `INFRA` | Monthly server cost in USD by college size, interpolated between points |
| `U` | AI and transcription cost per activity (test, practice, GD, Story Relay, etc.) |
| `PLANS` | Quotas per plan and list price by college size |
| `MKT` | Market offers and their discounts |
| `DEF` | Starting values for company spending, target profit and yearly discount |
| `PRESET` | Values used by the Full company, Founder-led start and Cloud cost only buttons |

Unit costs come from the AceFluent production cost audit dated 30 November 2026 (AWS Mumbai list prices, Amazon Nova 2 Lite for marking, AssemblyAI at $0.21 per audio hour). All figures exclude GST. Company-spending values are estimates; replace them with real numbers. Review the constants every 6 months against the real AWS and AssemblyAI bills.
