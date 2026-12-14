declare const line: { amount_paise: bigint; commission: string }
declare const netDisbursedPaise: bigint
declare const commissionPaise: number
declare const money: { percentOf(base: bigint, pct: string): bigint }

// ruleid: money-float-conversion
const a = parseFloat(line.commission)
// ruleid: money-float-conversion
const b = Number(line.amount_paise)
// ruleid: money-float-conversion
const c = Math.round(commissionPaise * 2)
// ruleid: money-float-conversion
const d = commissionPaise.toFixed(2)
// ruleid: money-float-literal
const e = commissionPaise * 0.02

// ok: money-float-conversion
const f = money.percentOf(netDisbursedPaise, '2.5000')
// ok: money-float-conversion
const g = Number(process.env.PORT)
// ok: money-float-literal
const h = 1.5 * 60
