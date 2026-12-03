# AceFluent Cost and Pricing Calculator

Works out what one AceFluent student really costs us, when we break even, and how to get the cost down. It also has a separate, clean view for showing colleges the price.

It is a static web page. No build step, no server, no database, no dependencies.

## Two views

| View | For | Shows |
|---|---|---|
| **Team view (internal)** | Founders and sales team | Every cost, profit, break-even, year-one plan, cost target planner |
| **College view** | Colleges, in demos and proposals | Price per student per year, month and day, college total, what each student gets, savings against current spend. No internal costs or margins. |

Open `index.html#college` to open the college view with the switch hidden.

> **Warning:** the college view hides our costs on screen, but the numbers are still in `js/model.js`, which anyone can read in the browser. Before sending a link to a college, host it behind a password, or share the college view only on your own screen or as a PDF (browser Print, then Save as PDF).

## Team view, step by step

1. **Our target this year.** New students to onboard (default 10,000), students per college (1,000), students already on AceFluent (1,465 real students), plan and price offer. Shows colleges needed and the monthly pace.
2. **What AceFluent really costs.** The 6-person team's stipends, office and tools, marketing, sales commission, support and reserve, plus the cloud cost (servers and AI marking). Every amount is editable.
3. **When do we break even?** A chart of cost per student falling as students grow, a year-one month-by-month table, and a comparison of the plans.
4. **Cost target planner.** Enter the cost per student you want. Path A: how many students and colleges it takes, and when. Path B: what percentage to cut in each area (servers, AI, team, office, brand marketing, winning colleges, commission, support, reserve), with how to do it and a realistic limit for each. Automatic plan, or drag the sliders yourself.

Settings are saved in the browser (localStorage). "Reset everything" returns to the starting values.

## Starting values (edit on the page)

| Area | Starting value |
|---|---|
| Team (6 members, student stipends) | CEO ₹15,000, CTO ₹15,000, full-stack ₹12,000, AI and content ₹12,000, sales ₹10,000, marketing and student success ₹10,000 = ₹74,000 a month |
| Office, tools, compliance | Tools ₹8,000, desk ₹5,000, phones ₹3,000, accountant ₹4,000 = ₹20,000 a month |
| Brand marketing | ₹15,000 a month |
| Cost to win one college | ₹25,000, spread over 2 years |
| Sales commission | 5% of price |
| Support per college | ₹1,500 a month |
| Late-payment reserve | 5% of price |
| Prices | Lite ₹399, Core ₹499, Pro ₹599 per student per year |
| Minimum fee per college | ₹3,00,000 a year |

## Files

| Path | What it is |
|---|---|
| `index.html` | Page layout |
| `css/style.css` | Styles |
| `js/model.js` | All the cost maths and constants. No page code, so it can be tested. |
| `js/app.js` | Page logic: inputs, views, chart |
| `tests/model.test.js` | Tests for the cost maths: `node --test tests/model.test.js` |
| `docs/AceFluent_Pricing_Fact_Sheet.pdf` | Earlier fact sheet (older figures) |

## Where the cloud numbers come from (measured, December 2026)

All constants are at the top of `js/model.js`. They come from our own accounts, read-only:

| Constant | Source |
|---|---|
| `P` | AWS Mumbai unit prices: Fargate rates from our bill, RDS, Redis and EC2 from the AWS Pricing API |
| `TIERS` | The servers AceFluent needs at 2,500 / 5,000 / 10,000 / 20,000 / 50,000 / 1,00,000 students. Peak load measured on 1 Dec 2026: 10% of students start a test in the same hour. |
| `MEASURED` | November 2026 AWS bill: $144.54 + $26.02 GST for 1,465 real students (23 demo and internal accounts excluded). The "Pilot" setup reproduces it within 1% (a test checks this). |
| `MODELS`, `GDU` | AI cost per activity. A full test measured at $0.0256 (Bedrock + AssemblyAI, 5 spoken answers of 36.6 s on average). Group discussion measured at about $0.019 per student. Story Relay not measured yet (assumed equal to group discussion). |
| `USAGE` | Real use, measured July–December 2026: 70.4% of the 1,465 real students use AceFluent; active students use 41% of their test quota and 11% of practice; real students have not used group discussion or Story Relay yet (all use so far was demo accounts). Colleges pay for every student, but AI and servers cost only for real use. "Full use (worst case)" is one click away. |
| `cloudGst` | 18% GST on AWS and AssemblyAI bills. Set 0 in Advanced settings if the company claims input tax credit. |

Full evidence: `AceFluent/.acefluent-audit/10-RUNS/RUN-626-cost-analysis-calculator/EVIDENCE.md`. Not yet measured: AssemblyAI streaming hours (only visible in the AssemblyAI dashboard).

Re-measure every 3 months: update `MEASURED`, `P` and `MODELS` from the latest bills and run the tests.

## Deploy

Any static host works. Upload the whole folder (`index.html`, `css/`, `js/`). The page has `noindex`, but it contains internal costs, so keep it behind a password or private link (for example Netlify password protection).
