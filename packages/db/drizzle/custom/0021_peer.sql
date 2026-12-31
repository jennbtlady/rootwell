-- People raising money for you (fundraising, the Mutt Strut stage). Idempotent.
-- Rollback notes are in docs/fundraising/mutt-strut.md.
--
-- Supporters have their own accounts (Jenn, 2026-12-31). They are not staff: they hold no
-- membership in the organization, see only the pages and teams they own, and never read
-- donor records. The public reads campaign, page and team pages through the security
-- definer functions at the end of this file.

-- Row meta and audit.
do $$
declare t text;
begin
  foreach t in array array['fundraiser_pages', 'fundraiser_teams'] loop
    execute format('drop trigger if exists set_row_meta on %I', t);
    execute format('create trigger set_row_meta before insert or update on %I for each row execute function app.set_row_meta()', t);
    execute format('drop trigger if exists audit on %I', t);
    execute format('create trigger audit after insert or update or delete on %I for each row execute function app.audit_trigger()', t);
  end loop;
end $$;

-- Linked rows belong to the same organization. Optional links are checked when set.
drop trigger if exists check_org_campaign_id on fundraiser_pages;
create trigger check_org_campaign_id before insert or update on fundraiser_pages for each row execute function app.check_child_org('campaigns', 'campaign_id');
drop trigger if exists check_org_constituent_id on fundraiser_pages;
create trigger check_org_constituent_id before insert or update on fundraiser_pages for each row execute function app.check_child_org('constituents', 'constituent_id');
drop trigger if exists check_org_team_id on fundraiser_pages;
create trigger check_org_team_id before insert or update on fundraiser_pages for each row when (new.team_id is not null) execute function app.check_child_org('fundraiser_teams', 'team_id');
drop trigger if exists check_org_campaign_id on fundraiser_teams;
create trigger check_org_campaign_id before insert or update on fundraiser_teams for each row execute function app.check_child_org('campaigns', 'campaign_id');
drop trigger if exists check_org_fund_id on campaigns;
create trigger check_org_fund_id before insert or update on campaigns for each row when (new.fund_id is not null) execute function app.check_child_org('funds', 'fund_id');
drop trigger if exists check_org_fundraiser_page_id on gifts;
create trigger check_org_fundraiser_page_id before insert or update on gifts for each row when (new.fundraiser_page_id is not null) execute function app.check_child_org('fundraiser_pages', 'fundraiser_page_id');
drop trigger if exists check_org_fundraiser_page_id on recurring_plans;
create trigger check_org_fundraiser_page_id before insert or update on recurring_plans for each row when (new.fundraiser_page_id is not null) execute function app.check_child_org('fundraiser_pages', 'fundraiser_page_id');

-- Web addresses: the same rule as giving pages.
alter table campaigns drop constraint if exists campaigns_slug_format;
alter table campaigns add constraint campaigns_slug_format check (slug is null or slug ~ '^[a-z0-9]([a-z0-9-]{1,48}[a-z0-9])$');
alter table fundraiser_pages drop constraint if exists fundraiser_pages_slug_format;
alter table fundraiser_pages add constraint fundraiser_pages_slug_format check (slug ~ '^[a-z0-9]([a-z0-9-]{1,58}[a-z0-9])$');
alter table fundraiser_teams drop constraint if exists fundraiser_teams_slug_format;
alter table fundraiser_teams add constraint fundraiser_teams_slug_format check (slug ~ '^[a-z0-9]([a-z0-9-]{1,58}[a-z0-9])$');

-- A page's team is in the same campaign, and a supporter changes only their own words, photo,
-- goal and team. Status, owner, donor record and campaign are for staff and the system.
create or replace function app.guard_fundraiser_page() returns trigger
language plpgsql as $$
begin
  if new.team_id is not null and not exists (select 1 from fundraiser_teams t where t.id = new.team_id and t.campaign_id = new.campaign_id) then
    raise exception 'that team is in a different campaign' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and not app.has_role(new.org_id, '{owner,admin,staff,system}') then
    if new.status is distinct from old.status or new.owner_user_id is distinct from old.owner_user_id
       or new.constituent_id is distinct from old.constituent_id or new.campaign_id is distinct from old.campaign_id
       or new.slug is distinct from old.slug or new.approved_at is distinct from old.approved_at then
      raise exception 'only staff can change that' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_fundraiser_page on fundraiser_pages;
create trigger guard_fundraiser_page before insert or update on fundraiser_pages for each row execute function app.guard_fundraiser_page();

create or replace function app.guard_fundraiser_team() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' and not app.has_role(new.org_id, '{owner,admin,staff,system}') then
    if new.status is distinct from old.status or new.captain_user_id is distinct from old.captain_user_id
       or new.campaign_id is distinct from old.campaign_id or new.slug is distinct from old.slug then
      raise exception 'only staff can change that' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_fundraiser_team on fundraiser_teams;
create trigger guard_fundraiser_team before update on fundraiser_teams for each row execute function app.guard_fundraiser_team();

-- RLS. Staff read and manage everything in their organization. A supporter reads and edits
-- the pages they own and the teams they captain. New pages and teams are made by the system
-- actor, after the API checks the campaign is open.
alter table fundraiser_pages enable row level security;
drop policy if exists fundraiser_pages_select on fundraiser_pages;
create policy fundraiser_pages_select on fundraiser_pages for select to authenticated
  using (app.has_role(org_id, '{owner,admin,staff}') or owner_user_id = app.uid());
drop policy if exists fundraiser_pages_insert on fundraiser_pages;
create policy fundraiser_pages_insert on fundraiser_pages for insert to authenticated with check (app.has_role(org_id, '{owner,admin,staff}'));
drop policy if exists fundraiser_pages_update on fundraiser_pages;
create policy fundraiser_pages_update on fundraiser_pages for update to authenticated
  using (app.has_role(org_id, '{owner,admin,staff}') or owner_user_id = app.uid())
  with check (app.has_role(org_id, '{owner,admin,staff}') or owner_user_id = app.uid());
drop policy if exists fundraiser_pages_delete on fundraiser_pages;
create policy fundraiser_pages_delete on fundraiser_pages for delete to authenticated using (app.has_role(org_id, '{owner,admin}'));

alter table fundraiser_teams enable row level security;
drop policy if exists fundraiser_teams_select on fundraiser_teams;
create policy fundraiser_teams_select on fundraiser_teams for select to authenticated
  using (app.has_role(org_id, '{owner,admin,staff}') or captain_user_id = app.uid());
drop policy if exists fundraiser_teams_insert on fundraiser_teams;
create policy fundraiser_teams_insert on fundraiser_teams for insert to authenticated with check (app.has_role(org_id, '{owner,admin,staff}'));
drop policy if exists fundraiser_teams_update on fundraiser_teams;
create policy fundraiser_teams_update on fundraiser_teams for update to authenticated
  using (app.has_role(org_id, '{owner,admin,staff}') or captain_user_id = app.uid())
  with check (app.has_role(org_id, '{owner,admin,staff}') or captain_user_id = app.uid());
drop policy if exists fundraiser_teams_delete on fundraiser_teams;
create policy fundraiser_teams_delete on fundraiser_teams for delete to authenticated using (app.has_role(org_id, '{owner,admin}'));

-- Money raised through campaigns, pages and teams, for public progress bars. Counts every
-- gift as soon as it is recorded (not only posted ones), nets out refunds, and leaves out
-- soft credits and pledges.
create or replace function app.raised_for_page(p_page uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(amount), 0) from gifts where fundraiser_page_id = p_page and gift_type not in ('soft_credit', 'pledge')
$$;
create or replace function app.raised_for_campaign(p_campaign uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(amount), 0) from gifts where campaign_id = p_campaign and gift_type not in ('soft_credit', 'pledge')
$$;
create or replace function app.raised_for_team(p_team uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(g.amount), 0) from gifts g join fundraiser_pages p on p.id = g.fundraiser_page_id
   where p.team_id = p_team and g.gift_type not in ('soft_credit', 'pledge')
$$;
revoke all on function app.raised_for_page(uuid), app.raised_for_campaign(uuid), app.raised_for_team(uuid) from public;

-- "Riley D." for public pages: first name and last initial, never a full name or email.
create or replace function app.public_name(p_constituent uuid) returns text
language sql stable security definer set search_path = public as $$
  select case when c.type = 'person' then trim(coalesce(c.first_name, '') || ' ' || coalesce(left(c.last_name, 1) || '.', '')) else c.display_name end
    from constituents c where c.id = p_constituent
$$;
revoke all on function app.public_name(uuid) from public;

-- A public campaign page: open only when the campaign is on the web and the organization has
-- people raising money for it.
create or replace function app.public_campaign(p_slug text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', c.id, 'orgId', c.org_id, 'orgName', o.name, 'name', c.name, 'slug', c.slug, 'story', c.story,
    'headerImagePath', c.header_image_path, 'goal', c.goal_amount, 'startsOn', c.starts_on, 'endsOn', c.ends_on,
    'fundId', c.fund_id, 'yearRound', c.year_round, 'showLeaderboard', c.show_leaderboard, 'approvePagesFirst', c.approve_pages_first,
    'raised', app.raised_for_campaign(c.id),
    'donors', (select count(distinct g.constituent_id) from gifts g where g.campaign_id = c.id and g.gift_type not in ('soft_credit', 'pledge', 'refund')),
    'pages', (select count(*) from fundraiser_pages p where p.campaign_id = c.id and p.status = 'live'),
    'topPages', case when c.show_leaderboard then coalesce((select jsonb_agg(x order by x.raised desc, x.title) from (
        select p.slug, p.title, p.photo_path as "photoPath", app.raised_for_page(p.id) as raised
          from fundraiser_pages p where p.campaign_id = c.id and p.status = 'live'
         order by app.raised_for_page(p.id) desc, p.title limit 10) x), '[]') else '[]'::jsonb end,
    'teams', coalesce((select jsonb_agg(x order by x.raised desc, x.name) from (
        select t.id, t.slug, t.name, app.raised_for_team(t.id) as raised,
               (select count(*) from fundraiser_pages p where p.team_id = t.id and p.status = 'live') as members
          from fundraiser_teams t where t.campaign_id = c.id and t.status = 'live') x), '[]'),
    'stripeAccount', case when app.org_writable(c.org_id) then (select i.account_id from integrations i where i.org_id = c.org_id and i.provider = 'stripe' and i.status = 'connected') end,
    'sample', o.sample_org_enabled,
    'branding', o.branding,
    'logoPath', o.logo_path
  )
  from campaigns c join organizations o on o.id = c.org_id
  where c.slug = lower(p_slug) and c.public_on and c.active
    and exists (select 1 from organization_modules m where m.org_id = c.org_id and m.module = 'peer_fundraising')
$$;

-- A public supporter page: live pages only, inside an open campaign.
create or replace function app.public_fundraiser_page(p_slug text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'slug', p.slug, 'title', p.title, 'story', p.story, 'photoPath', p.photo_path, 'goal', p.goal_amount,
    'fundraiser', app.public_name(p.constituent_id),
    'raised', app.raised_for_page(p.id),
    'donors', (select count(distinct g.constituent_id) from gifts g where g.fundraiser_page_id = p.id and g.gift_type not in ('soft_credit', 'pledge', 'refund')),
    'supporters', coalesce((select jsonb_agg(x order by x.at desc) from (
        select app.public_name(g.constituent_id) as name, g.donor_message as message, max(g.created_at) as at
          from gifts g where g.fundraiser_page_id = p.id and g.gift_type not in ('soft_credit', 'pledge', 'refund')
         group by g.constituent_id, g.donor_message order by max(g.created_at) desc limit 20) x), '[]'),
    'team', (select jsonb_build_object('slug', t.slug, 'name', t.name) from fundraiser_teams t where t.id = p.team_id and t.status = 'live'),
    'campaign', app.public_campaign(c.slug)
  )
  from fundraiser_pages p join campaigns c on c.id = p.campaign_id
  where p.slug = lower(p_slug) and p.status = 'live' and app.public_campaign(c.slug) is not null
$$;

-- A public team page: the team, its total, and its members' live pages.
create or replace function app.public_team(p_slug text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', t.id, 'slug', t.slug, 'name', t.name, 'story', t.story, 'goal', t.goal_amount,
    'raised', app.raised_for_team(t.id),
    'members', coalesce((select jsonb_agg(x order by x.raised desc, x.title) from (
        select p.slug, p.title, p.photo_path as "photoPath", app.public_name(p.constituent_id) as fundraiser, app.raised_for_page(p.id) as raised
          from fundraiser_pages p where p.team_id = t.id and p.status = 'live') x), '[]'),
    'captainPageSlug', (select p.slug from fundraiser_pages p where p.team_id = t.id and p.status = 'live' and p.owner_user_id = t.captain_user_id order by p.created_at limit 1),
    'campaign', app.public_campaign(c.slug)
  )
  from fundraiser_teams t join campaigns c on c.id = t.campaign_id
  where t.slug = lower(p_slug) and t.status = 'live' and app.public_campaign(c.slug) is not null
$$;
grant execute on function app.public_campaign(text), app.public_fundraiser_page(text), app.public_team(text) to anon;

-- Supporters upload their own page photo into the organization's public image folder, named
-- for their account: {org}/s-{their user id}-{random}.{ext}. Only while the organization has
-- an open campaign. Staff uploads keep the 0018 policies.
drop policy if exists branding_supporter_insert on storage.objects;
create policy branding_supporter_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'branding'
    and name ~ ('^[0-9a-f-]{36}/s-' || auth.uid()::text || '-[a-z0-9]+\.(png|jpe?g|webp)$')
    and exists (select 1 from campaigns c where c.org_id = app.branding_folder_org(name) and c.public_on and c.active)
  );
drop policy if exists branding_supporter_delete on storage.objects;
create policy branding_supporter_delete on storage.objects for delete to authenticated
  using (bucket_id = 'branding' and name ~ ('^[0-9a-f-]{36}/s-' || auth.uid()::text || '-'));

-- What a signed-in supporter may know about the campaigns, organizations and teams they are
-- part of: names and web addresses only. They cannot read those tables themselves.
create or replace function app.supporter_campaign_names() returns table (id uuid, name text, slug text)
language sql stable security definer set search_path = public as $$
  select c.id, c.name, c.slug from campaigns c
   where exists (select 1 from fundraiser_pages p where p.campaign_id = c.id and p.owner_user_id = app.uid())
$$;
create or replace function app.supporter_org_names() returns table (id uuid, name text)
language sql stable security definer set search_path = public as $$
  select o.id, o.name from organizations o
   where exists (select 1 from fundraiser_pages p where p.org_id = o.id and p.owner_user_id = app.uid())
$$;
create or replace function app.supporter_team_names() returns table (id uuid, name text, slug text, captain_user_id uuid)
language sql stable security definer set search_path = public as $$
  select t.id, t.name, t.slug, t.captain_user_id from fundraiser_teams t
   where exists (select 1 from fundraiser_pages p where p.team_id = t.id and p.owner_user_id = app.uid())
      or t.captain_user_id = app.uid()
$$;

-- Who to tell about a new gift on a page: the owner's sign-in email and first name. Only the
-- system actor for the page's organization can ask (the webhook, after recording the gift).
create or replace function app.fundraiser_owner(p_org uuid, p_page uuid) returns table (email text, first_name text, title text, slug text)
language sql stable security definer set search_path = public as $$
  select u.email::text, c.first_name, p.title, p.slug
    from fundraiser_pages p join auth.users u on u.id = p.owner_user_id join constituents c on c.id = p.constituent_id
   where p.id = p_page and p.org_id = p_org and app.is_system() and app.system_org_id() = p_org
$$;
revoke all on function app.fundraiser_owner(uuid, uuid) from public;
grant execute on function app.raised_for_page(uuid), app.raised_for_campaign(uuid), app.raised_for_team(uuid) to authenticated;

-- The sample organization shows people raising money for it (CLAUDE.md rule 6): its spring
-- campaign is on the web as a walk, two donors run pages on one team, and the two sample
-- online gifts (and the refund of one) came through those pages. A trigger on the sample's
-- second online gift, named to run after app.sample_refund (0020) so the refund exists.
create or replace function app.sample_team_pages() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_key text := left(replace(new.org_id::text, '-', ''), 10); v_team uuid; v_a uuid; v_b uuid; v_c1 uuid; v_c2 uuid;
begin
  if not exists (select 1 from organizations where id = new.org_id and sample_org_enabled) or new.campaign_id is null then return new; end if;
  insert into organization_modules (org_id, module) values (new.org_id, 'peer_fundraising') on conflict do nothing;
  update campaigns set slug = 'sample-walk-' || v_key, public_on = true, story = 'Walk with us in May. Every dollar stocks the pantry shelves for a family.', fund_id = new.fund_id
   where id = new.campaign_id;
  select constituent_id into v_c1 from gifts where org_id = new.org_id and external_id = 'ch_sample_1';
  v_c2 := new.constituent_id;
  insert into fundraiser_teams (org_id, campaign_id, name, slug) values (new.org_id, new.campaign_id, 'Shelf Stockers', 'shelf-stockers-' || v_key) returning id into v_team;
  insert into fundraiser_pages (org_id, campaign_id, constituent_id, team_id, slug, title, story, goal_amount, approved_at)
  values (new.org_id, new.campaign_id, v_c1, v_team, 'sample-page-a-' || v_key, 'Walking for my neighbors', 'I volunteer on Saturdays. Help me fill the shelves.', 500, now())
  returning id into v_a;
  insert into fundraiser_pages (org_id, campaign_id, constituent_id, team_id, slug, title, goal_amount, approved_at)
  values (new.org_id, new.campaign_id, v_c2, v_team, 'sample-page-b-' || v_key, 'My first pantry walk', 250, now())
  returning id into v_b;
  update gifts set fundraiser_page_id = v_a where org_id = new.org_id and external_id = 'ch_sample_1';
  update gifts set fundraiser_page_id = v_b where org_id = new.org_id and external_id in ('ch_sample_2', 're_sample_1');
  return new;
end $$;
drop trigger if exists sample_team_pages on gifts;
create trigger sample_team_pages after insert on gifts for each row when (new.external_id = 'ch_sample_2') execute function app.sample_team_pages();
