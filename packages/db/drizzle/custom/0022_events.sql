-- Events and tickets (fundraising, the Mutt Strut stage, milestone 2). Idempotent.
-- Rollback notes are in docs/fundraising/mutt-strut.md.

do $$
declare t text;
begin
  foreach t in array array['events', 'ticket_types', 'event_questions', 'event_orders', 'event_attendees'] loop
    execute format('drop trigger if exists set_row_meta on %I', t);
    execute format('create trigger set_row_meta before insert or update on %I for each row execute function app.set_row_meta()', t);
    execute format('drop trigger if exists audit on %I', t);
    execute format('create trigger audit after insert or update or delete on %I for each row execute function app.audit_trigger()', t);
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

-- Linked rows belong to the same organization.
do $$
declare r record;
begin
  for r in select * from (values
    ('ticket_types', 'events', 'event_id', false),
    ('event_questions', 'events', 'event_id', false),
    ('event_orders', 'events', 'event_id', false),
    ('event_attendees', 'events', 'event_id', false),
    ('event_attendees', 'event_orders', 'order_id', false),
    ('event_attendees', 'ticket_types', 'ticket_type_id', false),
    ('events', 'campaigns', 'campaign_id', true),
    ('event_orders', 'constituents', 'buyer_constituent_id', true),
    ('event_attendees', 'constituents', 'constituent_id', true),
    ('gifts', 'event_orders', 'event_order_id', true)
  ) as v(child, parent, col, optional) loop
    execute format('drop trigger if exists check_org_%s on %I', r.col, r.child);
    if r.optional then
      execute format('create trigger check_org_%s before insert or update on %I for each row when (new.%I is not null) execute function app.check_child_org(%L, %L)', r.col, r.child, r.col, r.parent, r.col);
    else
      execute format('create trigger check_org_%s before insert or update on %I for each row execute function app.check_child_org(%L, %L)', r.col, r.child, r.parent, r.col);
    end if;
  end loop;
end $$;

alter table events drop constraint if exists events_slug_format;
alter table events add constraint events_slug_format check (slug ~ '^[a-z0-9]([a-z0-9-]{1,48}[a-z0-9])$');
alter table ticket_types drop constraint if exists ticket_types_money;
alter table ticket_types add constraint ticket_types_money check (price >= 0 and fair_market_value >= 0 and fair_market_value <= price and (quantity is null or quantity >= 0));
alter table events drop constraint if exists events_capacity;
alter table events add constraint events_capacity check (capacity is null or capacity >= 0);

-- Events, ticket types and questions: staff read, owners and admins change.
do $$
declare t text;
begin
  foreach t in array array['events', 'ticket_types', 'event_questions'] loop
    execute format('drop policy if exists %1$s_select on %1$I', t);
    execute format('create policy %1$s_select on %1$I for select to authenticated using (app.has_role(org_id, ''{owner,admin,staff}''))', t);
    execute format('drop policy if exists %1$s_write on %1$I', t);
    execute format('create policy %1$s_write on %1$I for all to authenticated using (app.has_role(org_id, ''{owner,admin}'')) with check (app.has_role(org_id, ''{owner,admin}''))', t);
  end loop;
end $$;

-- Orders are made and paid by the system actor (public checkout, then the Stripe webhook).
-- Staff read them. Attendees: staff read and check people in; owners and admins delete.
drop policy if exists event_orders_select on event_orders;
create policy event_orders_select on event_orders for select to authenticated using (app.has_role(org_id, '{owner,admin,staff}'));
drop policy if exists event_orders_write on event_orders;
create policy event_orders_write on event_orders for all to authenticated using (app.has_role(org_id, '{system}')) with check (app.has_role(org_id, '{system}'));
drop policy if exists event_attendees_select on event_attendees;
create policy event_attendees_select on event_attendees for select to authenticated using (app.has_role(org_id, '{owner,admin,staff}'));
drop policy if exists event_attendees_insert on event_attendees;
create policy event_attendees_insert on event_attendees for insert to authenticated with check (app.has_role(org_id, '{system}'));
drop policy if exists event_attendees_update on event_attendees;
create policy event_attendees_update on event_attendees for update to authenticated
  using (app.has_role(org_id, '{owner,admin,staff}')) with check (app.has_role(org_id, '{owner,admin,staff}'));
drop policy if exists event_attendees_delete on event_attendees;
create policy event_attendees_delete on event_attendees for delete to authenticated using (app.has_role(org_id, '{owner,admin}'));

-- Tickets taken: paid ones, plus checkouts started in the last 30 minutes, so two people
-- cannot buy the last ticket at once. Per ticket type, and for the whole event.
create or replace function app.tickets_taken(p_event uuid, p_type uuid default null) returns int
language sql stable security definer set search_path = public as $$
  select (
    (select count(*) from event_attendees a where a.event_id = p_event and (p_type is null or a.ticket_type_id = p_type))
    + (select coalesce(sum((select count(*) from jsonb_array_elements(o.guests) g where p_type is null or (g->>'ticketTypeId')::uuid = p_type)), 0)
         from event_orders o where o.event_id = p_event and o.status = 'pending' and o.created_at > now() - interval '30 minutes')
  )::int
$$;
revoke all on function app.tickets_taken(uuid, uuid) from public;

-- A public event page: only when the event is on the web and the organization has events.
-- Ticket types show only while on sale, with how many are left.
create or replace function app.public_event(p_slug text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', e.id, 'orgId', e.org_id, 'orgName', o.name, 'slug', e.slug, 'title', e.title, 'description', e.description,
    'startsAt', e.starts_at, 'endsAt', e.ends_at, 'timezone', o.timezone,
    'locationName', e.location_name, 'locationAddress', e.location_address, 'onlineUrl', e.online_url,
    'headerImagePath', e.header_image_path, 'askDonation', e.ask_donation, 'walkersMakePages', e.walkers_make_pages,
    'campaignId', e.campaign_id,
    'campaignSlug', (select c.slug from campaigns c where c.id = e.campaign_id and c.public_on),
    'capacityLeft', case when e.capacity is null then null else greatest(0, e.capacity - app.tickets_taken(e.id)) end,
    'ticketTypes', coalesce((select jsonb_agg(x order by x.sort, x.price) from (
        select t.id, t.name, t.description, t.price, t.fair_market_value as "fairMarketValue", t.sort_order as sort,
               case when t.quantity is null then null else greatest(0, t.quantity - app.tickets_taken(e.id, t.id)) end as "left"
          from ticket_types t
         where t.event_id = e.id and t.active
           and (t.sales_start is null or t.sales_start <= now()) and (t.sales_end is null or t.sales_end > now())) x), '[]'),
    'questions', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'label', q.label, 'kind', q.kind, 'choices', q.choices, 'required', q.required) order by q.sort_order, q.label)
                             from event_questions q where q.event_id = e.id), '[]'),
    'stripeAccount', case when app.org_writable(e.org_id) then (select i.account_id from integrations i where i.org_id = e.org_id and i.provider = 'stripe' and i.status = 'connected') end,
    'sample', o.sample_org_enabled,
    'branding', o.branding,
    'logoPath', o.logo_path
  )
  from events e join organizations o on o.id = e.org_id
  where e.slug = lower(p_slug) and e.public_on
    and exists (select 1 from organization_modules m where m.org_id = e.org_id and m.module = 'events')
$$;
grant execute on function app.public_event(text) to anon;
