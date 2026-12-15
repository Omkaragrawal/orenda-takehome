# 3. Key flows

Every flow uses the worked loan **L-1001**: Lender A, PL, journey Standard, Net Disbursed ₹10,00,000, ARN
`LA-778201`, sold by Ravi, a sub-agent of Acme Associates, which is paid `separate`. The table names are the ones in
[02-database.md](02-database.md).

**In the sequence diagrams:** a solid arrow is a call or request, and a dashed arrow is a reply or a message through
Kafka.

## 3.0 The everyday path (context for the four flows)

```mermaid
flowchart LR
    A[Agent signs up] --> K{KYC approved by ops?}
    K -- no --> K2[Stays pending, cannot submit]
    K -- yes --> L[Agent live]
    L --> AP[Create application]
    AP --> C0[Customer OTP: consent to Orenda]
    C0 --> UP[Upload documents, marked pending scan]
    UP --> SC[Async: malware scan, Aadhaar masked, then clean]
    SC --> C[Customer OTP: consent per lender]
    C --> F[Send to up to 5 lenders in parallel]
    F --> S1[API lender: adapter sends, webhooks come back]
    F --> S2[Portal, email or sheet lender: ops submits and updates by hand]
    S1 --> T[One timeline per application per lender]
    S2 --> T
    T --> D{Lender asks for more documents?}
    D -- yes --> P[That lender's TAT clock pauses until upload]
    T --> N[Agent notified on every applied status change]
    T --> X{TAT missed?}
    X -- yes --> XA[One alert to ops per breach]
```

- **Consent comes in two steps.** First, consent to Orenda processing the customer's data for this application,
  before any document is uploaded. Then consent per lender, before anything is shared with that lender. Both are OTP
  links to the customer's mobile.
- **Consent can't be faked from the agent's phone.**
  - The customer's mobile can't be an agent's mobile. Both point to the same `mobile` table, so this is a single lookup.
  - The same mobile showing up on many customers is flagged.
  - OTP proof (time, IP, device) is stored.
  - Ops calls back a sample of customers every week.
- **Documents start as `pending scan`.** A worker scans them for malware and masks Aadhaar numbers in region, and
  only then is a document `clean` and shareable. Uploading stays fast: masking is done in the background.
- **The 5-lender limit** is checked on the server under a row lock on the application (A-14).
- **Partial failure:** each application-lender row is its own job with its own retries. If 1 of 5 lenders is down, the other 4
  carry on.
- **TAT with several document requests:** the clock pauses on the first open request and resumes when the last one
  is fulfilled, from the time that was left.
- **One intake path for status:** API webhooks, ops console edits and uploaded status sheets all become a
  `lender_event_raw` row first. In R1, ops records email-only lenders' statuses in the console.

---

## 3.1 A webhook arrives twice and out of order

**What happens on L-1001:**
- 12 Jan 10:05: Lender A sends `DISBURSED` (lender time 10:00).
- 12 Jan 10:06: the same `DISBURSED` again.
- 13 Jan 09:00: a late `APPROVED` arrives (lender time 11 Jan 16:00).

```mermaid
sequenceDiagram
    participant LA as Lender A
    participant API as API (webhook intake)
    participant DB as Postgres
    participant Q as Kafka
    participant W as Status worker

    LA->>API: POST DISBURSED (event id e-91)
    API->>API: Verify signature
    API->>DB: Insert lender_event_raw + outbox row, one transaction
    API-->>LA: 200 OK
    DB-->>Q: Outbox publisher sends e-91
    Q-->>W: Process e-91
    W->>DB: One transaction: lock application_lender, check transition, write status_event, create disbursal, payout_event expected, notification outbox, mark e-91 processed

    LA->>API: POST DISBURSED again (same id e-91)
    API->>DB: Insert, on conflict do nothing (already stored)
    API-->>LA: 200 OK, nothing else happens

    LA->>API: POST APPROVED (late)
    API->>DB: Insert lender_event_raw + outbox row
    API-->>LA: 200 OK
    Q-->>W: Process late APPROVED
    W->>DB: Lock application_lender, DISBURSED to APPROVED not allowed, write status_event ignored_stale
```

**The rules:**
1. **Store first, then answer.** The raw event and its outbox row are committed before the 200. If we crash before
   that, the lender retries.
2. **Duplicates are dropped at the door.** The key is `UNIQUE(lender_id, idempotency_key)`. The key is the lender's
   event id. If a lender sends none, it's a hash of (ARN, lender status, lender time, payload hash), so two genuine
   events with the same status but different content are both kept.
3. **Applying an event is one transaction:** the status change, the disbursal, the `accrued` payout events (the commission owed from today), the
   notification outbox row and marking the raw event processed. A crash part-way leaves nothing behind, and a replay
   finds the event already processed.
4. **Order is decided by a transition table, not by timestamps.** `lender_status_transition` lists every allowed
   move explicitly:
   - **Skipping forward is fine:** `DISBURSED` can arrive without `APPROVED` ever being sent.
   - **Listed loops are fine:** underwriting → documents needed → underwriting is allowed because it's in the table.
     A lender's request for documents also opens a `document_request`, so it's tracked as its own item and not only
     as a status.
   - **A move that isn't listed is ignored,** and recorded as `ignored_stale`. Milestone statuses (approved,
     disbursed) carry a rank, so a late event below the current milestone is recognised as stale.
   - **Timestamps only break ties** between two allowed moves.
5. **Allowed backwards moves are explicit.** `DISBURSED → CANCELLED` or `DISBURSED → FORECLOSED` is allowed, and it
   starts a clawback (flow 3.3) when the lender's effective date is within 90 days of disbursal.
6. **A correction is not a duplicate.** If the lender sends `DISBURSED` again with a different amount, it's stored as
   `needs_review`. Ops confirms it, a new disbursal version is created, and the amounts owed are corrected by
   delta events.
7. **Days late is the same case.** Ops-entered statuses take the same path, with `source = ops`.
8. **Agents are notified only on applied changes.** Ignored events stay visible on the ops timeline.
9. **Failures:** a message that keeps failing moves to a retry topic and then a dead-letter topic. While a message
   for a loan is in retry, later messages for the same loan wait behind it, so a foreclosure can't overtake its
   disbursal. Ops can replay it from the console,
   which is safe because of rule 3.

---

## 3.2 An organisation crosses a slab late in the month

Today's rates are flat (A-04). The rule model supports slabs, and this flow shows them on an **illustrative** rule,
switched on only for this example.

**The illustrative rule:** Acme's organisation-level agent rule for Lender A PL Standard is 2% up to ₹1 crore of
Acme's monthly Net Disbursed, and 2.2% above that, for **every** loan that month. On 28 Jan a new disbursal takes
Acme's January volume past ₹1 crore.

```mermaid
sequenceDiagram
    participant W as Status worker
    participant DB as Postgres
    participant Q as Kafka
    participant R as Repricing job

    W->>DB: New Acme disbursal on 28 Jan, add to agent_slab_state (rule, Acme, Jan)
    W->>DB: Volume crosses 1 crore, write reprice request to outbox
    DB-->>Q: Reprice (rule, Acme, Jan)
    Q-->>R: Reprice (rule, Acme, Jan)
    R->>DB: Lock the agent_slab_state row, bump reprice_seq
    loop Every Acme disbursal in January
        R->>DB: target = org total at 2.2%, minus each sub-agent's own share, rounded to the paisa
        R->>DB: booked = sum of accrued + slab_adjusted for this loan and beneficiary
        R->>DB: post slab_adjusted = target minus booked (skip if zero)
    end
    R->>DB: Commit, release the lock
```

**For L-1001:** the organisation total goes from 2% (₹20,000) to 2.2% (₹22,000), so +₹2,000. Ravi's share is his
own flat 1.6% (₹16,000), so the whole +₹2,000 is Acme's: ₹22,000 − ₹16,000 = ₹6,000, up from ₹4,000. This slab case is
illustrative and separate from the worked ledger in [§2.6](02-database.md#26-worked-loan-l-1001-in-the-ledger), which uses
the flat 2%.

**Why this is simple here:** agents are paid only after the lender pays (A-02). The lender pays for January loans in
February, so on 28 Jan nothing has been paid and no money has to come back from anyone. Only the amounts owed change.

**The rules:**
1. **Target minus already booked.** The job works out what each loan *should* be at the new slab, compares it with
   everything booked for that loan and beneficiary, and posts only the difference. Running it twice posts nothing
   the second time, and crossing two slabs in one month is still correct.
2. **One lock per rule, beneficiary and month.** Two disbursals crossing the slab at the same moment queue behind the
   same lock.
3. **Idempotency key:** `slab:{disbursal}:{beneficiary}:{month}:{rule_version}:{reprice_seq}`. `reprice_seq` goes up on
   every reprice, so a later reprice that lands on a slab used before still gets a new key.
4. **Every party can have its own slab,** with its own state row:
   - the organisation total (as above), in `agent_slab_state`;
   - a sub-agent's own rule, if it had slabs, in `agent_slab_state` keyed by that agent;
   - the lender's rule, on Orenda's monthly volume with that lender, in `lender_slab_state`. This raises the
     expected receivable that reconciliation checks.

   Each rule's `slab_scope` says what volume counts: the journey, the whole product, or everything with that lender.
5. **When the organisation and a sub-agent cross slabs on the same day,** the job:
   - always locks the organisation's state row first, then the sub-agent's, so two jobs can't deadlock;
   - computes the organisation total first, then the sub-agent's share;
   - checks that the share is not more than the total;
   - gives the organisation total minus share as the organisation's share.
6. **Months follow the IST calendar.**
   - At month close (a few days after month end) the slab state rows are frozen.
   - A disbursal backdated into a closed month goes into the next open month as a prior-period adjustment.
   - A clawback after month close doesn't re-tier the closed month.
7. **Already-paid loans:** if a loan in the month was already released and paid (a lender that paid early), the
   positive difference is released in the next payout. It needs no new cash from the lender, because the agent
   uplift is Orenda's cost, but the loan must still be one whose lender payment matched.
8. **Dropping back under a slab before month close.** Volume counts only loans that still stand. A cancellation or
   clawback that takes Acme's January volume back under ₹1 crore before month close re-tiers **down** with the same
   job: the target falls back to 2%, target minus booked is negative, and `reprice_seq` goes up. In an open month
   nothing has normally been paid, so only the amounts owed fall. If a loan was already paid (rule 7), the negative
   difference becomes a recovery, netted like a clawback (flow 3.3). Once the month closes, its slab is final.

---

## 3.3 Clawback after the agent has been paid

On 20 Mar 2027, Lender A reports L-1001 as `FORECLOSED`, 67 days after disbursal, so inside the 90-day window
(A-08). Ravi was paid ₹15,680 (₹16,000 less ₹320 TDS) and Acme ₹4,640 on 12 Feb.

```mermaid
sequenceDiagram
    participant LA as Lender A
    participant W as Status worker
    participant C as Clawback job
    participant DB as Postgres
    participant FIN as Finance
    participant P as Payout worker
    participant B as Bank

    LA->>W: FORECLOSED, effective 20 Mar (via flow 3.1)
    W->>DB: DISBURSED to FORECLOSED allowed, 67 days, within 90
    W-->>C: Clawback L-1001 (queued)
    C->>DB: Lender side, credit note 25,000 + GST 4,500
    C->>DB: Ravi paid already, clawback 16,000 to recovery_receivable
    C->>DB: Acme paid already, clawback 4,720 to recovery_receivable
    C-->>FIN: Recovery shows as pending for both payees
    FIN->>DB: Upload March statement (flow 3.4), the -29,500 line matches the credit note
    FIN->>P: April batch, made by one finance user, approved by another
    P->>DB: Ravi line, +25,000 March loans, -16,000 recovery. New FY, so TDS 500 on the full 25,000
    P->>B: Transfer 8,500 to Ravi (frozen bank account)
    B-->>P: Settled, UTR
    P->>DB: Post paid and recovered events
```

**What each party ends with:**

| Party | Result |
|---|---|
| Ravi | Cash ₹15,680 + ₹8,500 = ₹24,180, plus TDS ₹320 + ₹500 = ₹820, makes ₹25,000, his true earnings. The financial year ended on 31 Mar, between the clawback and this transfer, so the fallback applies: TDS from the closed year isn't changed, the new commission is taxed in full, and the recovery is taken in full (A-10). |
| Acme | ₹4,720 recovery (the ₹4,640 it received + ₹80 TDS), taken from its 12 Apr transfer: ₹7,375 for its March loans, less ₹125 TDS and the ₹4,720, so ₹2,530. Its GST reversal waits for Acme's own credit note; whether the ₹720 is taken before that credit note arrives is to be consulted (A-18). |
| Lender A | Its March statement takes back ₹29,500, matched to Orenda's credit note. Its TDS on that statement is on the new commission only, for the same year-end reason (A-17). |
| Orenda | Revenue and expense for L-1001 both go back to zero. |

**The rules:**
1. **What happens depends on how far the money got:**
   - owed but not yet paid (whether or not the lender has paid): the amount owed since disbursal is reversed with a
     journal entry;
   - paid: the amount becomes a `recovery_receivable` for that payee;
   - in a payout batch whose bank outcome isn't known yet: the clawback waits until the transfer settles or fails,
     then follows one of the paths above, so a payable is never reversed while the bank may still pay it.
2. **Recovery is netted** from the payee's next transfers. Within one financial year, TDS is worked out on the amount
   due after netting, so the payee's TDS stays at exactly the configured % of what they truly earned. Had this
   clawback been netted in the same year, Ravi would have ₹9,000 due, TDS ₹180 and ₹8,820 transferred. Across a year
   end, the fallback above applies (A-10). A transfer is never negative: anything left carries forward, and each partial recovery is its own `recovered` event.
3. **Who owes it:** if a sub-agent has had nothing to net against for 2 payout cycles, two events in one journal
   entry move the debt to the organisation: `recovery_transferred_out` on the sub-agent and `recovery_transferred_in`
   on the organisation (A-09). For an organisation paid `org_only`, the organisation owes it from the
   start.
4. **Write-off** of an unrecoverable amount needs a finance maker and a different finance checker.
5. **Every step is a new event** with a balanced journal entry. Nothing already paid is edited.

---

## 3.4 A lender statement that doesn't match our records

On 10 Feb, finance uploads Lender A's January statement (an Excel file). It covers 180 loans, and one bank receipt
pays its total. Here are two of the loans:

| ARN | Our expected | Statement | Result |
|---|---|---|---|
| `LA-778201` (L-1001) | ₹25,000 + ₹4,500 GST − ₹500 lender TDS | ₹25,000 + ₹4,500 GST − ₹500 TDS | **matched**: cash allocated, Ravi and Acme released |
| `LA-778940` (L-1002) | 2.5% × ₹4,50,000 = ₹11,250 | 2.25% = ₹10,125 | **rate_mismatch** ₹1,125: held, goes to finance |

```mermaid
sequenceDiagram
    participant FU as Finance user
    participant API as API
    participant S3 as S3
    participant Q as Kafka
    participant PP as Statement parser (Python)
    participant RC as Recon worker
    participant DB as Postgres

    FU->>API: Upload Lender A January statement
    API->>S3: Store file (encrypted)
    API->>DB: statement row + outbox, one transaction
    DB-->>Q: Parse request
    Q-->>PP: Parse with Lender A template v4
    PP->>DB: statement_line rows (ARN, signed amount, GST) + outbox
    DB-->>Q: Parsed
    Q-->>RC: Reconcile statement
    RC->>DB: Match lines to disbursals by ARN, compare with expected
    RC->>DB: Allocate the bank receipt (UTR) to matched lines
    RC->>DB: L-1001 matched and funded, payout_event released for Ravi and Acme
    RC->>DB: L-1002 rate_mismatch, recon_exception, its payees held
    DB-->>FU: Exception queue, 1 open
```

Released lines then go into the next payout batch, which a finance maker creates and a different finance user
approves (flow 3.3 shows the bank step).

**Matching is three-way:** what we expect (disbursals × lender rule), what the statement says, and the cash the bank
actually received. Expected cash is commission + GST − the TDS the lender deducts at its configured rate (A-17). A loan is released only when its statement line is matched **and** fully allocated from a real
bank receipt.

| Class | Meaning | What happens |
|---|---|---|
| matched | ARN found, amount equal to the paisa, cash allocated | Payees released |
| short_payment / excess_payment | ARN found, amount differs | Exception; payees of that loan held |
| rate_mismatch | Amount fits a different rate | Exception; payees held |
| missing_loan | We have a disbursal the statement doesn't include | Exception; chase the lender; payees held |
| unknown_loan | Statement has an ARN we don't know | Exception; ops investigates (for example a loan made outside the platform) |
| credit-note line | Negative line for a clawback | Matched to Orenda's credit note, not to a disbursal |
| lender_tds_mismatch | Only the TDS deducted differs from the lender's configured rate | Exception to finance; checked against the lender's TDS certificate, not treated as a short payment |
| in_transit | Disbursed just before the cutoff | Not an error; expected in the next statement |
| cash short or long | Bank receipt differs from the statement total | Lines are funded in order of match, and the rest is held until the cash arrives |

**The rules:**
1. **Only matched, funded loans are released (A-02).** One disputed loan never blocks the other 179. A matched
   credit-note line counts towards funding: the bank receipt plus the credit notes it nets must cover the positive
   lines it pays. The lender's TDS is parsed per line, so a TDS-only gap is told apart from a short payment.
2. **Every difference goes to a person, even 1 paisa (A-13).**
   - Differences of ₹1 or less are grouped so finance can approve them in one click, and the approval is logged on
     each line.
   - Larger resolutions need a maker and a different checker.
3. **How an exception is closed:**
   - the lender pays the difference in a later statement;
   - our rule was wrong, so product fixes it (a new approved version) and delta events correct the expected amount;
     or
   - finance accepts the lender's figure, with a second approver.

   Who bears an accepted shortfall is a setting on the lender rule (A-16). The default passes it on in proportion:
   L-1002's lender paid 90% of what was expected, so its payees get 90% (an organisation total of ₹9,000 becomes
   ₹8,100). The other setting has Orenda absorb it.
4. **Matching keys, in order:** ARN, then the lender's application reference. A fuzzy match (same customer phone
   hash, amount, date ±2 days) is only shown to ops as a **suggestion**. It never matches automatically.
5. **Re-uploading the same file changes nothing.** The file hash is unique per lender and month.
6. **A new statement format** gets a new parser template version, tested on the sample file before it's switched on.
   PDF statements use per-lender templates, and the long tail is keyed in by ops through an upload template.
