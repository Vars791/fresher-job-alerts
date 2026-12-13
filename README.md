# Fresher Job Alerts

A Google Apps Script project that filters job descriptions for explicit zero-experience eligibility and disclosed pay. A scheduled run sends up to three email digests, skipping empty categories and previously sent roles.

**JavaScript · Google Apps Script · REST and HTML feeds · Node.js tests**

## What reaches the inbox

| Digest | Salaried minimum | Hourly minimum |
| --- | ---: | ---: |
| India, core technical | ₹5.5 lakh/year | Excluded |
| Worldwide, remote technical | ₹5.5 lakh/year equivalent | US$20/hour |
| Worldwide, remote non-technical | ₹6 lakh/year equivalent | US$20/hour |

For example, an India software role listing ₹4–8 LPA fails because the bottom of the range is too low. A remote role advertising US$25/hour still needs explicit eligibility evidence in its description. A title such as “Junior Developer” alone is insufficient.

Bengaluru and Hyderabad rank first for India roles, then Mumbai. Remote roles paying at least US$30/hour receive priority. Each digest includes at most 35 results, the supporting experience phrase, location, pay, skill keywords and a link.

## How it works

1. Collect public postings from employer boards, Greenhouse, Lever, [Himalayas](https://himalayas.app/), [Jobicy](https://jobicy.com/) and [Remotive](https://remotive.com/).
2. Use supplied descriptions or fetch a rotating batch of up to 24 employer details per run. Cache reusable details for three hours.
3. Check experience, pay and location. Compare monthly amounts on an annual basis and use [ExchangeRate-API](https://www.exchangerate-api.com/) for currency conversion. Hourly comparisons use the published rate.
4. Rank the results and submit separate HTML emails using MailApp. A script lock reduces overlapping runs. Store hashed listing keys only after each successful email submission, for up to 60 days or 4,000 keys.

## Run your own copy

1. Open [Apps Script](https://script.google.com/) and create a project. Replace the contents of Code.gs with [Code.gs](Code.gs) and save.
2. Open **Project Settings → Script Properties**. Add a property named `ALERT_EMAIL` with your own address as the value. Keep it out of Git.
3. Run `previewAlerts` and review the permissions. Look at the execution log for counts. Manual previews use real feeds but send no mail.
4. Run `startAlerts` once to install a 15-minute trigger. Run `stopAlerts` to remove it. Google hosts the schedule. No web app deployment is needed.
5. Adjust the thresholds and skill keywords in `SETTINGS`. Review `sources_` before adding boards.

If you already have a running copy, uploading these files to GitHub is enough to showcase the project. Starting a second copy can cause duplicate emails.

## Test locally

Use Node.js 20 or later. No npm install or Google account is needed for the offline tests.

```sh
node --test tests/alerts.test.cjs
```

The tests cover salary boundaries, conflicting experience requirements, routing, duplicate suppression, the digest cap, safe HTML rendering and simulated scheduled delivery.

## Limits and privacy

- This is a reusable portfolio edition. The recipient is configured separately. No résumé, live script ID or account credentials are included.
- The filters use English text patterns. They can miss eligible jobs or misread complex requirements. Check the original listing for eligibility, work authorization, location restrictions and compensation.
- The sources cover selected result pages. Availability, response formats and employer coverage change. Missing descriptions and ambiguous pay can result in zero matches.
- Runs count toward [Apps Script quotas](https://developers.google.com/apps-script/guides/services/quotas). Remotive is checked at most once every six hours. Source attribution and original listing links are retained in emails.
- GitHub stores the source code. Changes in GitHub do not sync automatically to Apps Script.
