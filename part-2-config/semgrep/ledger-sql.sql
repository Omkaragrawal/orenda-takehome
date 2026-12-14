# ruleid: ledger-append-only-sql
update posting set amount_paise = 0 where id = $1;
# ruleid: ledger-append-only-sql
delete from payout_event where id = $1;
# ruleid: ledger-append-only-sql
grant select, update on journal_entry to app_agent;
# ruleid: no-float-money-column
alter table payout_line add column fee double precision;

# ruleid: ledger-append-only-sql
update public.posting set amount_paise = 0 where id = $1;
# ok: no-float-money-column
create table device_reading (reading real);
# ok: ledger-append-only-sql
insert into posting (journal_entry_id, ledger_account_id, amount_paise) values ($1, $2, $3);
# ok: ledger-append-only-sql
update application_lender set canonical_status = 'DISBURSED' where id = $1;
# ok: no-float-money-column
alter table payout_line add column fee_paise bigint not null default 0;
