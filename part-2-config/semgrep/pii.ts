declare const logger: { info(...a: unknown[]): void; error(...a: unknown[]): void }
declare const ctx: { logger: { warn(...a: unknown[]): void } }
declare const customer: { id: string; pan: string; mobileNumber: string; email: string }

// ruleid: no-console
console.log('customer created')
// ruleid: pii-in-log
logger.info('created', { pan: customer.pan })
// ruleid: pii-in-log
ctx.logger.warn(`OTP failed for ${customer.mobileNumber}`)
// ruleid: pii-in-log
logger.error('bounce', customer.email)

// ok: pii-in-log
logger.info('created', { customerId: customer.id })
