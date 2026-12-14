declare const db: any

// ruleid: ledger-append-only-querybuilder
await db.from('posting').where('id', 1).update({ amount_paise: 0 })
// ruleid: ledger-append-only-querybuilder
await db.query().from('payout_event').where('id', 1).delete()

// ok: ledger-append-only-querybuilder
await db.from('application_lender').where('id', 1).update({ canonical_status: 'DISBURSED' })
