# Haq (حق, हक़): know what you are owed when your UAE job ends

Haq is an AI agent for private-sector workers in the UAE. It works out end-of-service dues from the official rules and explains them in the worker's own language: Urdu, Hindi, Malayalam, Tagalog, Bengali, Arabic or English. It then drafts a polite letter to HR and says how to complain to MOHRE if the money is not paid.

Live demo: https://whatever0148-cmd.github.io/haq/

## Why

When a job ends, a worker has to check their final settlement themselves. The rules are in legal English and Arabic, and small details change the amount: basic versus full wage, unpaid absence, the one-year line, the two-year cap, notice. Haq gives a clear figure, line by line, with the rule and the source for each line.

## How it works

Code for facts, the model for words.

- **dues.js** is the rules engine. It covers gratuity, pay for unused annual leave, unpaid wages, notice pay, and what the employer may deduct. It refuses bad input with a plain reason instead of giving a wrong number.
- **agent.js** runs the chat. The model talks with the worker and calls five tools that run in the browser: `calculate_dues`, `leave_earned`, `draft_letter`, `get_rules` and `get_help`. The system prompt tells it never to work money out itself and never to ask for an Emirates ID, passport, labour card or bank details.
- **verify.js** reads every reply before the worker does. A dirham amount that no tool returned and the worker never typed goes back to the model once; if the model insists, the worker gets a warning. It reads Latin, Urdu, Arabic, Hindi, Bengali and Malayalam digits.
- **letter.js** writes the letter to HR and holds the MOHRE complaint routes.
- **index.html / app.js** show the chat and a form that works without any key.

### Rules used (checked 18 December 2026)

From Federal Decree-Law No. 33 of 2021, as published on [government.ae](https://beta.government.ae/information-and-services/jobs/end-of-service-benefits-for-employees-in-the-private-sector) and [u.ae](https://u.ae/en/information-and-services/jobs/sector-of-employment/employment-in-the-private-sector/terminating-employment-contracts):

| Rule | In the code |
|---|---|
| Gratuity needs one year of continuous service | Under 365 service days gives 0 |
| 21 days of basic wage a year for the first 5 years, then 30 days a year, with part years counted | `min(years,5)×21 + max(years−5,0)×30` days |
| Last basic wage only, no allowances | Gratuity uses `basicMonthly` |
| Unpaid absence is not service | Taken out of the days |
| Total gratuity at most two years' wage | Capped at 24 × basic |
| Part-time in proportion to hours | `partTimePercent` |
| Employer may deduct what the worker owes | `amountOwedToEmployer` |
| Paid within 14 days of the contract ending | `payBy` date |
| Unused annual leave paid on basic wage ([u.ae](https://u.ae/en/information-and-services/jobs/employment-in-the-private-sector/types-of-leaves-and-entitlements-in-the-private-sector/annual-leave)) | `unusedLeaveDays × day's basic` |
| Leave: 2 days a month from 6 to 12 months, 30 days a year after | `leaveEarned` |
| Notice 30 to 90 days; the side that cuts it short pays the missing days on the last wage | Added or deducted on full wage |

**Assumptions, shown to the user:** a day's wage is monthly ÷ 30 by default (the official pages don't say; some employers use × 12 ÷ 365, so there's a switch), a year is 365 days, and the two-year cap is on the basic wage. Arbitrary-dismissal compensation is left out because only a court sets it. Complaint routes and the two-year time limit come from [Gulf News](https://gulfnews.com/living-in-uae/ask-us/uae-labour-law-how-to-file-complaint-against-employer-mohre-1.500129382).

**Checking an offer:** type the settlement the employer offered and Haq shows the gap; the letter then asks how the offer was worked out.

**Who it does not cover:** domestic workers (own law), jobs under DIFC or ADGM rules, UAE nationals (pension law), and time covered by the voluntary savings scheme. The page says so and the assistant is told not to calculate for them.

Haq gives an estimate, not legal advice.

## Privacy

- No server and no database. The facts stay in the worker's browser.
- The assistant uses the visitor's own API key for any OpenAI-compatible model with tool calling (Google's Gemini API is the preset). The key is kept in that browser tab only and is gone when the tab closes, or at once with **Delete key**.
- Model replies are shown as plain text, never as HTML.
- All sample cases are made up.

## Run it

```
npm test            # 29 tests
python3 -m http.server 8080   # then open http://localhost:8080
```

No build step and no dependencies.

## Files

| File | What it is |
|---|---|
| `dues.js` | Rules engine |
| `agent.js` | System prompt, tools and the agent loop |
| `verify.js` | Checks every amount in the model's replies |
| `letter.js` | Letter to HR and MOHRE help |
| `samples.js` | Made-up cases |
| `app.js`, `index.html`, `styles.css` | The page |
| `tests/` | Engine and agent tests (the agent tests use a fake model) |
| `docs/` | Pitch deck, demo script, submission text |

## Licence

MIT. Built by Ahmed, with an AI coding assistant (Claude) writing most of the code under his direction.
