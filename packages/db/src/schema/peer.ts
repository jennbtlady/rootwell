import { index, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { money, rowMeta, uuidPk } from "./_shared";
import { campaigns } from "./coding";
import { constituents } from "./constituents";
import { organizations } from "./organizations";

/** A supporter page's state. "pending" waits for staff approval; "hidden" is taken down by staff. */
export const fundraiserPageStatus = pgEnum("fundraiser_page_status", ["pending", "live", "hidden"]);

/**
 * People raising money for you (fundraising, the Mutt Strut stage): a team under a campaign.
 * Team pages total their members' pages.
 */
export const fundraiserTeams = pgTable(
  "fundraiser_teams",
  {
    id: uuidPk(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => campaigns.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Public address: /t/{slug}. Unique across all organizations. */
    slug: text("slug").notNull(),
    story: text("story"),
    goalAmount: money("goal_amount"),
    /** The supporter account that started the team. Can rename it and edit its story. */
    captainUserId: uuid("captain_user_id"),
    status: fundraiserPageStatus("status").notNull().default("live"),
    ...rowMeta,
  },
  (t) => [uniqueIndex("fundraiser_teams_slug_uq").on(t.slug), index("fundraiser_teams_campaign_idx").on(t.campaignId)],
);

/**
 * One supporter's fundraising page under a campaign. The supporter is a donor record
 * (constituent_id) in the organization, and signs in with their own supporter account
 * (owner_user_id), which is not a staff membership.
 */
export const fundraiserPages = pgTable(
  "fundraiser_pages",
  {
    id: uuidPk(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => campaigns.id, { onDelete: "cascade" }),
    constituentId: uuid("constituent_id")
      .notNull()
      .references(() => constituents.id, { onDelete: "no action" }),
    ownerUserId: uuid("owner_user_id"),
    teamId: uuid("team_id").references(() => fundraiserTeams.id, { onDelete: "set null" }),
    /** Public address: /f/{slug}. Unique across all organizations. */
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    story: text("story"),
    /** In the public "branding" storage bucket, in the organization's folder, named for its owner. */
    photoPath: text("photo_path"),
    goalAmount: money("goal_amount"),
    status: fundraiserPageStatus("status").notNull().default("live"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    ...rowMeta,
  },
  (t) => [
    uniqueIndex("fundraiser_pages_slug_uq").on(t.slug),
    index("fundraiser_pages_campaign_idx").on(t.campaignId),
    index("fundraiser_pages_owner_idx").on(t.ownerUserId),
    index("fundraiser_pages_team_idx").on(t.teamId),
  ],
);
