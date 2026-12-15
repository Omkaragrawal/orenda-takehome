# Assumptions

Every design choice that rests on something I could not confirm is listed here. Other documents refer to these IDs
instead of repeating them. "Confirm with" says who at Orenda would settle it.

## Business and money

| ID | Assumption | Why it matters | If wrong | Confirm with |
|---|---|---|---|---|
| A-01 | Orenda acts as a Lending Service Provider (LSP) to its lenders. Lenders pay Orenda's fee; borrowers never pay Orenda. | Sets who pays whom and what borrower data we may hold. | Fee and data flows change. | Business, legal |
| A-02 | Agents are paid only after the lender has paid Orenda for that loan. Matched loans are paid even when other loans in the same statement are disputed. | Orenda never pays out money it has not received. | Agents would expect faster payouts and Orenda would need a credit reserve. | Finance |
| A-03 | Commission is always calculated on **Net Disbursed** (the amount the borrower actually received after deductions such as balance transfer or fees), never on the sanctioned or gross disbursed amount. | Matches how lenders pay today. | One field on the rate rule changes. | Finance |
| A-04 | Rates are flat per lender + product + journey today. The rule model supports monthly volume slabs, but none are switched on. | The brief asks for slabs; Orenda's real contracts are flat. | Slabs can be switched on per rule without a schema change. | Product |
| A-05 | An agent's rate is a default per lender + product + journey. The product team can override it for one organisation or one agent. There are no agent tiers. | Keeps the rule table small. | Tiers would be one more override scope. | Product |
| A-06 | In an organisation that is paid "separately", the sub-agent's rate is set as an override and the organisation keeps the rest of the agent rate. | Gives one clear owner for the split. | The split would need its own rule type. | Product, finance |
| A-07 | A rate change goes live only after a second product person approves it. A change never alters a past payout; it applies from its effective date. | Past payouts stay explainable. | — | Product |
| A-08 | A cancellation or foreclosure within 90 days of disbursal triggers a clawback of the whole commission for every party on that loan. | Brief rule. | Window becomes a field on the lender rule. | Finance |
| A-09 | A clawback on money already paid is recovered from the payee's next transfers. If the payee has nothing to net against for 2 payout cycles, the parent organisation owes it. | The network is liable for its sub-agents. | Recovery order changes, not the data model. | Finance |
| A-10 | A commission is owed to the payee from the day the loan is disbursed, and paid only after the lender's payment for that loan is matched (then it's released). TDS is deducted, and paid to the government, when Orenda transfers, on the amount due after clawbacks are netted off. Netting adjusts TDS only within one financial year. If there's nothing to net against, or the original TDS was deducted in a financial year that has since closed, the fallback applies: the new commission is taxed in full, the clawback is recovered in full, and TDS already deducted stays as it was. The TDS % is configurable (2% in examples). **Business decision:** TDS is taken when Orenda transfers, as Orenda does today. Tax rules generally tie TDS to the earlier of crediting or paying the commission, so whether the `released` step counts as crediting is flagged for the CA; the design stays as it is. | Matches Orenda's practice. | The TDS calculation moves to the release event; the data model stays the same. | CA |
| A-11 | GST is configurable (18% in examples). Orenda adds GST to its invoice to the lender and issues a credit note on clawback. GST-registered payees invoice Orenda and are paid commission plus GST; others are paid commission only. TDS is calculated on the commission, not the GST. | Simple, standard treatment. | Rates or bases change in config. | CA |
| A-12 | A loan whose payee is not yet known (shown as `TBC` in today's sheet) is held until ops assigns a payee. | Money is never paid to a guess. | — | Ops |
| A-13 | Every reconciliation difference goes to a person, even 1 paisa. Differences of ₹1 or less can be approved together in one batch. | Money must reconcile to the paisa. | A tolerance band would be one setting. | Finance |
| A-14 | An application-lender row (one application sent to one lender) that is withdrawn or rejected still counts towards the limit of 5 lenders per application. | Stops agents from cycling lenders on one borrower. | The count query changes. | Product |
| A-15 | The ARN (Application Reference Number) is the lender's tracking ID and the key for matching lender statements. Our own application ID can differ from it. | Today the two differ on about a quarter of loans. | — | Ops |
| A-16 | When finance accepts a lender's lower figure for a loan, a setting on the lender rule decides who bears it. The default `pass_to_payees` scales each payee's amount by what the lender actually paid divided by what was expected (lender paid 90%, so the payee gets 90%). The alternative, `orenda_absorbs`, pays the payee in full and Orenda's margin takes the loss. The setting used is recorded on the event. | Most of the market passes the shortfall on; some contracts don't. | Change the setting per lender rule; no schema change. | Finance, product |
| A-17 | Lenders deduct TDS from the commission they pay Orenda, at a rate configured per lender (2% in examples). Expected cash from a statement is commission + GST − that TDS. A credit note from a financial year that has closed doesn't reduce the lender's TDS base (the same year-end rule as A-10). Orenda books the deducted TDS as `tds_receivable` and matches it against the lender's TDS certificates every quarter. | Without it, every lender payment would look short and no agent would be paid. | The rate is a lender setting. | Finance, CA |
| A-18 | **To be consulted.** When a clawback includes GST paid to a GST-registered payee (Acme's ₹720) and the payee hasn't yet sent its GST credit note, does Orenda recover the GST part at once with the commission, or only after the credit note arrives? The docs show the full amount netted, with the GST held in `gst_input_reversal_pending` until the credit note arrives. Both options use the same accounts. | Decides how much of a payee's next transfer is held back. | Recover only the commission at first; no schema change. | CA (to be consulted) |

## Volumes and team

| ID | Assumption | Source |
|---|---|---|
| A-20 | Today: 3,000 agents, 20,000 applications a month, 60% sent to more than one lender, 4,000 disbursals a month. In 18 months: 15,000 agents and about 5× the volume. | Brief |
| A-21 | Applications sent to more than one lender go to 2.5 lenders on average, so about 38,000 application-lender rows a month today. Cost is also checked at 4 lenders (56,000). | My estimate |
| A-22 | Peak load is about 5× the average hour (month-end statements and payouts). | My estimate |
| A-23 | The team (lead + 4 engineers) starts on Mon 4 Jan 2027. Release 1 is a controlled pilot at the end of April 2027. | My plan |
| A-24 | In week 0, before the team starts, Orenda begins SMS template registration (DLT), WhatsApp provider onboarding, bank payout file onboarding and lender sandbox requests. In week 1, lenders share sample statements and webhook specs, and finance signs off sample ledger postings. | These external steps take weeks and would otherwise block M2 |
| A-25 | About 12 of the 25 lenders have APIs with webhooks. The rest are updated by ops through the console or a status sheet upload. | Brief ("about half") |

## Regulation and data

| ID | Assumption | Source |
|---|---|---|
| A-30 | Borrower data is personal data under the DPDP Act 2023. The DPDP Rules 2025 phase in, with full obligations from 13 May 2027, two weeks after release 1. The design meets them from day one. | DPDP Rules 2025 |
| A-31 | Cyber incidents are reported to CERT-In within 6 hours. System logs are kept for 180 days, in India. | CERT-In directions, 2022 |
| A-32 | All data and backups stay in India: AWS Mumbai (ap-south-1) for production and AWS Hyderabad (ap-south-2) for disaster recovery. | Brief: "data stays in India" |
| A-33 | Borrower documents pass through Orenda to the lenders. They are stored encrypted, Aadhaar numbers are masked (by a background worker, before the document can be shared), and documents are deleted after a window agreed with the lenders (assumed 30 days after the last lender decision). | Data minimisation |
| A-34 | Tax rules are shown only as system behaviour (configurable rates, when TDS and GST are calculated). The exact rules are for Orenda's CA to confirm. | Scope choice |

## Prices

| ID | Assumption |
|---|---|
| A-40 | AWS prices are list prices for ap-south-1 as of Dec 2026, rounded. They are estimates for sizing, not a quote. USD→INR at ₹85. |
