-- The live auction (docs/fundraising/live-auction.md). Idempotent.
-- Rollback notes are in that doc.

do $$
declare t text;
begin
  foreach t in array array['auctions', 'auction_bidders', 'auction_items', 'auction_pledges', 'auction_checkouts'] loop
    execute format('drop trigger if exists set_row_meta on %I', t);
    execute format('create trigger set_row_meta before insert or update on %I for each row execute function app.set_row_meta()', t);
    execute format('drop trigger if exists audit on %I', t);
    execute format('create trigger audit after insert or update or delete on %I for each row execute function app.audit_trigger()', t);
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %1$s_select on %1$I', t);
    execute format('create policy %1$s_select on %1$I for select to authenticated using (app.has_role(org_id, ''{owner,admin,staff}''))', t);
  end loop;
end $$;

-- Linked rows belong to the same organization.
do $$
declare r record;
begin
  for r in select * from (values
    ('auctions', 'events', 'event_id', false),
    ('auction_bidders', 'auctions', 'auction_id', false),
    ('auction_bidders', 'constituents', 'constituent_id', true),
    ('auction_bidders', 'event_attendees', 'attendee_id', true),
    ('auction_items', 'auctions', 'auction_id', false),
    ('auction_items', 'auction_bidders', 'winning_bidder_id', true),
    ('auction_pledges', 'auctions', 'auction_id', false),
    ('auction_pledges', 'auction_bidders', 'bidder_id', false),
    ('auction_checkouts', 'auctions', 'auction_id', false),
    ('auction_checkouts', 'auction_bidders', 'bidder_id', false),
    ('gifts', 'auction_checkouts', 'auction_checkout_id', true)
  ) as v(child, parent, col, optional) loop
    execute format('drop trigger if exists check_org_%s on %I', r.col, r.child);
    if r.optional then
      execute format('create trigger check_org_%s before insert or update on %I for each row when (new.%I is not null) execute function app.check_child_org(%L, %L)', r.col, r.child, r.col, r.parent, r.col);
    else
      execute format('create trigger check_org_%s before insert or update on %I for each row execute function app.check_child_org(%L, %L)', r.col, r.child, r.parent, r.col);
    end if;
  end loop;
end $$;

alter table auction_bidders drop constraint if exists auction_bidders_number_positive;
alter table auction_bidders add constraint auction_bidders_number_positive check (number > 0 and number < 100000);
alter table auction_items drop constraint if exists auction_items_money;
alter table auction_items add constraint auction_items_money check (fair_market_value >= 0 and (opening_bid is null or opening_bid >= 0)
  and ((winning_bidder_id is null and winning_amount is null) or (winning_bidder_id is not null and winning_amount > 0)));
alter table auction_pledges drop constraint if exists auction_pledges_amount;
alter table auction_pledges add constraint auction_pledges_amount check (amount > 0);

-- The night is run by staff: they add bidders at the door, keep the item list, record each
-- winner and the fund-a-need paddles. Owners and admins set the auction up, delete things,
-- and take the money (checkouts), which the system actor also records from Stripe.
drop policy if exists auctions_write on auctions;
create policy auctions_write on auctions for all to authenticated using (app.has_role(org_id, '{owner,admin}')) with check (app.has_role(org_id, '{owner,admin}'));
-- Staff move the auction between open and closed on the night; only the next number and the
-- status, checked in app.guard_auction.
drop policy if exists auctions_staff_update on auctions;
create policy auctions_staff_update on auctions for update to authenticated using (app.has_role(org_id, '{staff}')) with check (app.has_role(org_id, '{staff}'));

create or replace function app.guard_auction() returns trigger
language plpgsql as $$
begin
  if not app.has_role(new.org_id, '{owner,admin,system}') and (
       new.pay_mode is distinct from old.pay_mode or new.number_mode is distinct from old.number_mode
       or new.card_required is distinct from old.card_required or new.event_id is distinct from old.event_id
       or new.status = 'checked_out' or old.status = 'checked_out') then
    raise exception 'only owners and admins can change that' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists guard_auction on auctions;
create trigger guard_auction before update on auctions for each row execute function app.guard_auction();

do $$
declare t text;
begin
  foreach t in array array['auction_bidders', 'auction_items', 'auction_pledges'] loop
    execute format('drop policy if exists %1$s_insert on %1$I', t);
    execute format('create policy %1$s_insert on %1$I for insert to authenticated with check (app.has_role(org_id, ''{owner,admin,staff}''))', t);
    execute format('drop policy if exists %1$s_update on %1$I', t);
    execute format('create policy %1$s_update on %1$I for update to authenticated using (app.has_role(org_id, ''{owner,admin,staff}'')) with check (app.has_role(org_id, ''{owner,admin,staff}''))', t);
    execute format('drop policy if exists %1$s_delete on %1$I', t);
    execute format('create policy %1$s_delete on %1$I for delete to authenticated using (app.has_role(org_id, ''{owner,admin}''))', t);
  end loop;
end $$;
-- Staff can take back a fund-a-need paddle tapped by mistake.
drop policy if exists auction_pledges_delete on auction_pledges;
create policy auction_pledges_delete on auction_pledges for delete to authenticated using (app.has_role(org_id, '{owner,admin,staff}'));

drop policy if exists auction_checkouts_write on auction_checkouts;
create policy auction_checkouts_write on auction_checkouts for all to authenticated using (app.has_role(org_id, '{owner,admin}')) with check (app.has_role(org_id, '{owner,admin}'));

-- Nobody signed in reads a bidder's saved-card ids. The server reads them as the system
-- actor when charging. Staff see only the card's label ("Visa ending 4242").
revoke select on auction_bidders from authenticated;
grant select (id, org_id, auction_id, number, constituent_id, attendee_id, name, email, card_label, created_at, updated_at, created_by, updated_by)
  on auction_bidders to authenticated;
grant insert, update, delete on auction_bidders to authenticated;
