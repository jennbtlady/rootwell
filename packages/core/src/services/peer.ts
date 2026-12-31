import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { slugWithSuffix, type CampaignPublicInput, type SupporterPageEdit, type SupporterPageInput } from "../schemas/peer";
import { matchOrCreateDonor } from "./online";
import type { Tx } from "./types";
import type { OrgBranding } from "../branding";

/**
 * People raising money for you (fundraising, the Mutt Strut stage).
 *
 * Three kinds of caller:
 * - staff, with their own claims (RLS scopes everything to their organization);
 * - a supporter, with their own claims: RLS lets them see and edit only the pages they own
 *   and the teams they captain;
 * - the system actor for one organization, for what a supporter may start but not write
 *   directly (a new page, a new team) and for totals and donor lists the supporter may see
 *   but not query. The API proves the supporter owns the page first.
 */

const num = (v: unknown) => (v == null ? null : String(v));
const suffix = () => randomBytes(3).toString("hex").slice(0, 4);

async function withSavepoint<T>(tx: Tx, name: string, fn: () => Promise<T>): Promise<T> {
  await tx.execute(sql.raw(`savepoint ${name}`));
  try {
    const r = await fn();
    await tx.execute(sql.raw(`release savepoint ${name}`));
    return r;
  } catch (e) {
    await tx.execute(sql.raw(`rollback to savepoint ${name}`));
    throw e;
  }
}

const isUniqueViolation = (e: unknown) => {
  const code = (e as { code?: string }).code ?? (e as { cause?: { code?: string } }).cause?.code;
  return code === "23505";
};

// ---- staff: campaigns' public side

export type PublicCampaignRow = {
  id: string;
  name: string;
  slug: string | null;
  story: string | null;
  headerImagePath: string | null;
  publicOn: boolean;
  showLeaderboard: boolean;
  approvePagesFirst: boolean;
  yearRound: boolean;
  fundId: string | null;
  goalAmount: string | null;
  startsOn: string | null;
  endsOn: string | null;
  active: boolean;
  raised: string;
  pages: number;
  pendingPages: number;
  teams: number;
};

const campaignSelect = sql`
  c.id, c.name, c.slug, c.story, c.header_image_path, c.public_on, c.show_leaderboard, c.approve_pages_first, c.year_round, c.fund_id,
  c.goal_amount::text, c.starts_on::text, c.ends_on::text, c.active,
  app.raised_for_campaign(c.id)::text as raised,
  (select count(*) from fundraiser_pages p where p.campaign_id = c.id and p.status <> 'hidden')::int as pages,
  (select count(*) from fundraiser_pages p where p.campaign_id = c.id and p.status = 'pending')::int as pending_pages,
  (select count(*) from fundraiser_teams t where t.campaign_id = c.id and t.status <> 'hidden')::int as teams`;

const mapCampaign = (r: Record<string, unknown>): PublicCampaignRow => ({
  id: r.id as string,
  name: r.name as string,
  slug: (r.slug as string | null) ?? null,
  story: (r.story as string | null) ?? null,
  headerImagePath: (r.header_image_path as string | null) ?? null,
  publicOn: Boolean(r.public_on),
  showLeaderboard: Boolean(r.show_leaderboard),
  approvePagesFirst: Boolean(r.approve_pages_first),
  yearRound: Boolean(r.year_round),
  fundId: (r.fund_id as string | null) ?? null,
  goalAmount: num(r.goal_amount),
  startsOn: num(r.starts_on),
  endsOn: num(r.ends_on),
  active: Boolean(r.active),
  raised: String(r.raised ?? "0"),
  pages: Number(r.pages),
  pendingPages: Number(r.pending_pages),
  teams: Number(r.teams),
});

export async function listPeerCampaigns(tx: Tx, orgId: string): Promise<PublicCampaignRow[]> {
  const r = await tx.execute(sql`select ${campaignSelect} from campaigns c where c.org_id = ${orgId} order by c.public_on desc, c.active desc, c.name`);
  return r.map((x) => mapCampaign(x as Record<string, unknown>));
}

export async function getPeerCampaign(tx: Tx, orgId: string, id: string): Promise<PublicCampaignRow | null> {
  const r = await tx.execute(sql`select ${campaignSelect} from campaigns c where c.org_id = ${orgId} and c.id = ${id}`);
  return r.length ? mapCampaign(r[0] as Record<string, unknown>) : null;
}

export type SaveResult = { ok: true } | { ok: false; reason: "forbidden" | "not_found" | "slug_taken" | "needs_slug" | "bad_image" | "bad_fund" };

/** Owners and admins. A campaign goes on the web only with a web address. */
export async function saveCampaignPublic(tx: Tx, orgId: string, id: string, p: CampaignPublicInput): Promise<SaveResult> {
  const role = await tx.execute(sql`select app.has_role(${orgId}, '{owner,admin}') as ok`);
  if (!(role[0] as { ok: boolean }).ok) return { ok: false, reason: "forbidden" };
  if (p.publicOn && !p.slug) return { ok: false, reason: "needs_slug" };
  if (p.headerImagePath && !p.headerImagePath.startsWith(`${orgId}/`)) return { ok: false, reason: "bad_image" };
  if (p.fundId && !(await tx.execute(sql`select 1 from funds where id = ${p.fundId} and org_id = ${orgId}`)).length) return { ok: false, reason: "bad_fund" };
  try {
    const r = await withSavepoint(tx, "camp", () =>
      tx.execute(sql`
        update campaigns set slug = ${p.slug ?? null}, story = ${p.story ?? null}, header_image_path = ${p.headerImagePath ?? null},
               public_on = ${p.publicOn}, show_leaderboard = ${p.showLeaderboard}, approve_pages_first = ${p.approvePagesFirst},
               year_round = ${p.yearRound}, fund_id = ${p.fundId ?? null}, goal_amount = ${p.goalAmount ?? null},
               starts_on = ${p.startsOn ?? null}, ends_on = ${p.endsOn ?? null}
         where org_id = ${orgId} and id = ${id}`),
    );
    return r.count > 0 ? { ok: true } : { ok: false, reason: "not_found" };
  } catch (e) {
    if (isUniqueViolation(e)) return { ok: false, reason: "slug_taken" };
    throw e;
  }
}

// ---- staff: supporter pages and teams

export type StaffPageRow = {
  id: string;
  slug: string;
  title: string;
  status: "pending" | "live" | "hidden";
  constituentId: string;
  fundraiser: string;
  teamId: string | null;
  teamName: string | null;
  goal: string | null;
  raised: string;
  donors: number;
  newDonors: number;
  createdAt: string;
};

export async function listCampaignPages(tx: Tx, orgId: string, campaignId: string): Promise<StaffPageRow[]> {
  const r = await tx.execute(sql`
    select p.id, p.slug, p.title, p.status, p.constituent_id, c.display_name, p.team_id, t.name as team_name, p.goal_amount::text as goal,
           app.raised_for_page(p.id)::text as raised, p.created_at,
           (select count(distinct g.constituent_id) from gifts g where g.fundraiser_page_id = p.id and g.gift_type <> 'refund')::int as donors,
           (select count(distinct g.constituent_id) from gifts g where g.fundraiser_page_id = p.id and g.gift_type <> 'refund'
              and not exists (select 1 from gifts e where e.constituent_id = g.constituent_id and e.gift_type not in ('refund', 'soft_credit')
                                and (e.gift_date < g.gift_date or (e.gift_date = g.gift_date and e.created_at < g.created_at))))::int as new_donors
      from fundraiser_pages p join constituents c on c.id = p.constituent_id left join fundraiser_teams t on t.id = p.team_id
     where p.org_id = ${orgId} and p.campaign_id = ${campaignId}
     order by p.status = 'pending' desc, app.raised_for_page(p.id) desc, p.title`);
  return r.map((x) => {
    const y = x as Record<string, unknown>;
    return {
      id: y.id as string, slug: y.slug as string, title: y.title as string, status: y.status as StaffPageRow["status"],
      constituentId: y.constituent_id as string, fundraiser: y.display_name as string, teamId: (y.team_id as string | null) ?? null,
      teamName: (y.team_name as string | null) ?? null, goal: num(y.goal), raised: String(y.raised), donors: Number(y.donors),
      newDonors: Number(y.new_donors), createdAt: String(y.created_at),
    };
  });
}

export type StaffTeamRow = { id: string; slug: string; name: string; status: "pending" | "live" | "hidden"; members: number; raised: string; goal: string | null };

export async function listCampaignTeams(tx: Tx, orgId: string, campaignId: string): Promise<StaffTeamRow[]> {
  const r = await tx.execute(sql`
    select t.id, t.slug, t.name, t.status, t.goal_amount::text as goal, app.raised_for_team(t.id)::text as raised,
           (select count(*) from fundraiser_pages p where p.team_id = t.id and p.status <> 'hidden')::int as members
      from fundraiser_teams t where t.org_id = ${orgId} and t.campaign_id = ${campaignId}
     order by app.raised_for_team(t.id) desc, t.name`);
  return r.map((x) => {
    const y = x as Record<string, unknown>;
    return { id: y.id as string, slug: y.slug as string, name: y.name as string, status: y.status as StaffTeamRow["status"], members: Number(y.members), raised: String(y.raised), goal: num(y.goal) };
  });
}

/** Staff approve, hide or fix a page. Approving records when. */
export async function staffUpdatePage(
  tx: Tx,
  orgId: string,
  id: string,
  e: { status?: "pending" | "live" | "hidden"; title?: string; story?: string | null; goal?: number | null },
): Promise<boolean> {
  const r = await tx.execute(sql`
    update fundraiser_pages set
      status = coalesce(${e.status ?? null}::fundraiser_page_status, status),
      approved_at = case when ${e.status ?? null} = 'live' and approved_at is null then now() else approved_at end,
      title = coalesce(${e.title ?? null}, title),
      story = case when ${e.story !== undefined} then ${e.story ?? null} else story end,
      goal_amount = case when ${e.goal !== undefined} then ${e.goal ?? null}::numeric else goal_amount end
     where org_id = ${orgId} and id = ${id} and app.has_role(${orgId}, '{owner,admin,staff}')`);
  return r.count > 0;
}

export async function staffUpdateTeam(tx: Tx, orgId: string, id: string, e: { status?: "pending" | "live" | "hidden"; name?: string }): Promise<boolean> {
  const r = await tx.execute(sql`
    update fundraiser_teams set status = coalesce(${e.status ?? null}::fundraiser_page_status, status), name = coalesce(${e.name ?? null}, name)
     where org_id = ${orgId} and id = ${id} and app.has_role(${orgId}, '{owner,admin,staff}')`);
  return r.count > 0;
}

/** The donors a supporter page brought in, for staff to thank and follow up. */
export type RecruitedDonor = { constituentId: string; name: string; total: string; gifts: number; lastGift: string; message: string | null; firstTimeDonor: boolean };

export async function pageDonors(tx: Tx, orgId: string, pageId: string): Promise<RecruitedDonor[]> {
  const r = await tx.execute(sql`
    select c.id, c.display_name, sum(g.amount)::text as total, (count(*) filter (where g.gift_type <> 'refund'))::int as gifts,
           max(g.gift_date)::text as last_gift, (array_agg(g.donor_message order by g.created_at desc) filter (where g.donor_message is not null))[1] as message,
           not exists (select 1 from gifts e where e.constituent_id = c.id and e.gift_type not in ('refund', 'soft_credit')
                         and (e.fundraiser_page_id is distinct from ${pageId}) and e.gift_date <= min(g.gift_date)) as first_time
      from gifts g join constituents c on c.id = g.constituent_id
     where g.org_id = ${orgId} and g.fundraiser_page_id = ${pageId} and g.gift_type not in ('soft_credit', 'pledge')
     group by c.id, c.display_name
     order by max(g.created_at) desc`);
  return r.map((x) => {
    const y = x as Record<string, unknown>;
    return {
      constituentId: y.id as string, name: y.display_name as string, total: String(y.total), gifts: Number(y.gifts), lastGift: String(y.last_gift),
      message: (y.message as string | null) ?? null, firstTimeDonor: Boolean(y.first_time),
    };
  });
}

// ---- supporters

export type SupporterPage = {
  id: string;
  orgId: string;
  orgName: string;
  campaignId: string;
  campaignName: string;
  campaignSlug: string | null;
  slug: string;
  title: string;
  story: string | null;
  photoPath: string | null;
  goal: string | null;
  status: "pending" | "live" | "hidden";
  teamId: string | null;
  teamName: string | null;
  teamSlug: string | null;
  isCaptain: boolean;
};

/** The pages a signed-in supporter owns, across every organization. Runs with their claims. */
export async function myFundraiserPages(tx: Tx, userId: string): Promise<SupporterPage[]> {
  const r = await tx.execute(sql`
    select p.id, p.org_id, o.name as org_name, p.campaign_id, c.name as campaign_name, c.slug as campaign_slug, p.slug, p.title, p.story, p.photo_path,
           p.goal_amount::text as goal, p.status, p.team_id, t.name as team_name, t.slug as team_slug, coalesce(t.captain_user_id = ${userId}, false) as is_captain
      from fundraiser_pages p
      join app.supporter_campaign_names() c on c.id = p.campaign_id
      join app.supporter_org_names() o on o.id = p.org_id
      left join app.supporter_team_names() t on t.id = p.team_id
     where p.owner_user_id = ${userId}
     order by p.created_at desc`);
  return r.map((x) => {
    const y = x as Record<string, unknown>;
    return {
      id: y.id as string, orgId: y.org_id as string, orgName: y.org_name as string, campaignId: y.campaign_id as string, campaignName: y.campaign_name as string,
      campaignSlug: (y.campaign_slug as string | null) ?? null, slug: y.slug as string, title: y.title as string, story: (y.story as string | null) ?? null,
      photoPath: (y.photo_path as string | null) ?? null, goal: num(y.goal), status: y.status as SupporterPage["status"], teamId: (y.team_id as string | null) ?? null,
      teamName: (y.team_name as string | null) ?? null, teamSlug: (y.team_slug as string | null) ?? null, isCaptain: Boolean(y.is_captain),
    };
  });
}

/** A supporter's page by id, only if they own it. Runs with their claims. */
export async function myFundraiserPage(tx: Tx, userId: string, pageId: string): Promise<SupporterPage | null> {
  return (await myFundraiserPages(tx, userId)).find((p) => p.id === pageId) ?? null;
}

export type OpenCampaign = { id: string; orgId: string; name: string; approvePagesFirst: boolean; teams: { id: string; name: string }[] };

/** A campaign a supporter can join: on the web, active, with people raising money. System or public. */
export async function openCampaignBySlug(tx: Tx, slug: string): Promise<OpenCampaign | null> {
  const r = await tx.execute(sql`select app.public_campaign(${slug}) as c`);
  const c = (r[0] as { c: Record<string, unknown> | null }).c;
  if (!c) return null;
  return {
    id: c.id as string,
    orgId: c.orgId as string,
    name: c.name as string,
    approvePagesFirst: Boolean(c.approvePagesFirst),
    teams: ((c.teams as { id: string; name: string }[]) ?? []).map((t) => ({ id: t.id, name: t.name })),
  };
}

export type CreatedPage = { pageId: string; slug: string; status: "pending" | "live"; constituentId: string; teamId: string | null };

/**
 * Makes a supporter's page, as the system actor for the campaign's organization, after the
 * API has checked the campaign is open and the supporter is signed in. The supporter becomes
 * (or matches) a donor record by name and email, the same rule as online gifts.
 */
export async function createSupporterPage(
  tx: Tx,
  campaign: OpenCampaign,
  who: { userId: string; email: string },
  p: SupporterPageInput,
): Promise<CreatedPage | "bad_team"> {
  const { constituentId } = await matchOrCreateDonor(tx, campaign.orgId, { name: `${p.firstName} ${p.lastName}`, email: who.email, address: null });
  let teamId: string | null = null;
  if (p.joinTeamId) {
    if (!campaign.teams.some((t) => t.id === p.joinTeamId)) return "bad_team";
    teamId = p.joinTeamId;
  }
  if (!teamId && p.newTeamName) teamId = (await createTeam(tx, campaign, who.userId, p.newTeamName)).teamId;
  const status = campaign.approvePagesFirst ? "pending" : "live";
  for (let i = 0; i < 5; i++) {
    const slug = slugWithSuffix(p.title, suffix());
    try {
      const r = await withSavepoint(tx, "fpage", () =>
        tx.execute(sql`
          insert into fundraiser_pages (org_id, campaign_id, constituent_id, owner_user_id, team_id, slug, title, story, photo_path, goal_amount, status, approved_at)
          values (${campaign.orgId}, ${campaign.id}, ${constituentId}, ${who.userId}, ${teamId}, ${slug}, ${p.title}, ${p.story ?? null},
                  ${p.photoPath ?? null}, ${p.goal ?? null}, ${status}::fundraiser_page_status, ${status === "live" ? sql`now()` : null})
          returning id`),
      );
      return { pageId: (r[0] as { id: string }).id, slug, status, constituentId, teamId };
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
    }
  }
  throw new Error("Could not pick a web address for the page");
}

/** A new team, captained by the supporter who started it. System actor. */
export async function createTeam(tx: Tx, campaign: OpenCampaign, userId: string, name: string): Promise<{ teamId: string; slug: string }> {
  for (let i = 0; i < 5; i++) {
    const slug = slugWithSuffix(name, suffix());
    try {
      const r = await withSavepoint(tx, "fteam", () =>
        tx.execute(sql`
          insert into fundraiser_teams (org_id, campaign_id, name, slug, captain_user_id, status)
          values (${campaign.orgId}, ${campaign.id}, ${name}, ${slug}, ${userId}, ${campaign.approvePagesFirst ? "pending" : "live"}::fundraiser_page_status)
          returning id`),
      );
      return { teamId: (r[0] as { id: string }).id, slug };
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
    }
  }
  throw new Error("Could not pick a web address for the team");
}

/** A supporter edits their own page. Runs with their claims; RLS and the guard trigger limit it. */
export async function updateMyPage(tx: Tx, userId: string, pageId: string, e: SupporterPageEdit, orgId: string): Promise<"ok" | "not_found" | "bad_photo"> {
  if (e.photoPath && !e.photoPath.startsWith(`${orgId}/s-${userId}-`)) return "bad_photo";
  const r = await tx.execute(sql`
    update fundraiser_pages set title = ${e.title}, story = ${e.story ?? null}, goal_amount = ${e.goal ?? null}, photo_path = ${e.photoPath ?? null}
     where id = ${pageId} and owner_user_id = ${userId}`);
  return r.count > 0 ? "ok" : "not_found";
}

/** Joins, leaves or switches team. Runs with the supporter's claims. */
export async function setMyTeam(tx: Tx, userId: string, pageId: string, teamId: string | null): Promise<boolean> {
  const r = await tx.execute(sql`update fundraiser_pages set team_id = ${teamId} where id = ${pageId} and owner_user_id = ${userId}`);
  return r.count > 0;
}

/** The captain renames the team or edits its story and goal. Runs with their claims. */
export async function updateMyTeam(tx: Tx, userId: string, teamId: string, e: { name: string; story?: string | null; goal?: number | null }): Promise<boolean> {
  const r = await tx.execute(sql`
    update fundraiser_teams set name = ${e.name}, story = ${e.story ?? null}, goal_amount = ${e.goal ?? null}
     where id = ${teamId} and captain_user_id = ${userId}`);
  return r.count > 0;
}

/** What a supporter's dashboard shows: their total and their donors. System actor, after the ownership check. */
export type SupporterStats = { raised: string; donors: { name: string; amount: string; date: string; message: string | null }[] };

export async function supporterStats(tx: Tx, orgId: string, pageId: string): Promise<SupporterStats> {
  const raised = await tx.execute(sql`select app.raised_for_page(${pageId})::text as r`);
  const donors = await tx.execute(sql`
    select c.display_name, g.amount::text, g.gift_date::text as date, g.donor_message
      from gifts g join constituents c on c.id = g.constituent_id
     where g.org_id = ${orgId} and g.fundraiser_page_id = ${pageId} and g.gift_type not in ('soft_credit', 'pledge', 'refund')
     order by g.created_at desc limit 200`);
  return {
    raised: (raised[0] as { r: string }).r,
    donors: donors.map((x) => {
      const y = x as Record<string, unknown>;
      return { name: y.display_name as string, amount: String(y.amount), date: String(y.date), message: (y.donor_message as string | null) ?? null };
    }),
  };
}

/** For the "you got a gift" note: the page's owner's email and first name. System actor only. */
export async function fundraiserNoticeTarget(tx: Tx, orgId: string, pageId: string): Promise<{ email: string; firstName: string | null; title: string; slug: string } | null> {
  const r = await tx.execute(sql`select * from app.fundraiser_owner(${orgId}, ${pageId})`);
  if (!r.length) return null;
  const y = r[0] as { email: string | null; first_name: string | null; title: string; slug: string };
  return y.email ? { email: y.email, firstName: y.first_name, title: y.title, slug: y.slug } : null;
}

// ---- public pages (anonymous role)


export type PublicCampaign = {
  id: string;
  orgId: string;
  orgName: string;
  name: string;
  slug: string;
  story: string | null;
  headerImagePath: string | null;
  goal: string | null;
  startsOn: string | null;
  endsOn: string | null;
  /** Where gifts go. Not shown to the public. */
  fundId: string | null;
  yearRound: boolean;
  showLeaderboard: boolean;
  approvePagesFirst: boolean;
  raised: string;
  donors: number;
  pages: number;
  topPages: { slug: string; title: string; photoPath: string | null; raised: string }[];
  teams: { id: string; slug: string; name: string; raised: string; members: number }[];
  stripeAccount: string | null;
  sample: boolean;
  branding: OrgBranding;
  logoPath: string | null;
};

export type PublicFundraiserPage = {
  id: string;
  slug: string;
  title: string;
  story: string | null;
  photoPath: string | null;
  goal: string | null;
  fundraiser: string;
  raised: string;
  donors: number;
  supporters: { name: string; message: string | null }[];
  team: { slug: string; name: string } | null;
  campaign: PublicCampaign;
};

export type PublicTeam = {
  id: string;
  slug: string;
  name: string;
  story: string | null;
  goal: string | null;
  raised: string;
  members: { slug: string; title: string; photoPath: string | null; fundraiser: string; raised: string }[];
  captainPageSlug: string | null;
  campaign: PublicCampaign;
};

async function json<T>(tx: Tx, q: ReturnType<typeof sql>): Promise<T | null> {
  const r = await tx.execute(q);
  return ((r[0] as { j: T | null } | undefined)?.j ?? null) as T | null;
}

export const publicCampaign = (tx: Tx, slug: string) => json<PublicCampaign>(tx, sql`select app.public_campaign(${slug}) as j`);
export const publicFundraiserPage = (tx: Tx, slug: string) => json<PublicFundraiserPage>(tx, sql`select app.public_fundraiser_page(${slug}) as j`);
export const publicTeam = (tx: Tx, slug: string) => json<PublicTeam>(tx, sql`select app.public_team(${slug}) as j`);

/** Leaves out what the public never sees: the organization's id and its Stripe account. */
export function publicView<T extends { campaign?: PublicCampaign; orgId?: string; stripeAccount?: string | null }>(x: T) {
  const strip = (c: PublicCampaign) => {
    const { orgId: _o, stripeAccount, ...rest } = c;
    return { ...rest, takingGifts: !!stripeAccount };
  };
  if ("campaign" in x && x.campaign) return { ...x, campaign: strip(x.campaign) };
  return strip(x as unknown as PublicCampaign);
}
