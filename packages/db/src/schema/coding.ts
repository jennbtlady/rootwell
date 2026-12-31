import { boolean, index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { day, money, rowMeta, uuidPk } from "./_shared";
import { organizations } from "./organizations";

/** Funds, campaigns and appeals: the three standard ways a gift is coded. */
const codingColumns = () => ({
  id: uuidPk(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  code: text("code"),
  description: text("description"),
  active: boolean("active").notNull().default(true),
  startsOn: day("starts_on"),
  endsOn: day("ends_on"),
  ...rowMeta,
});

export const funds = pgTable("funds", { ...codingColumns(), /** QuickBooks income account name. */ incomeAccount: text("income_account") }, (t) => [
  uniqueIndex("funds_org_name_uq").on(t.orgId, t.name),
  uniqueIndex("funds_org_code_uq").on(t.orgId, t.code),
]);

export const campaigns = pgTable(
  "campaigns",
  {
    ...codingColumns(),
    goalAmount: money("goal_amount"),
    // The public side (fundraising, the Mutt Strut stage). A campaign with a web address and
    // "on the web" switched on has a public page where supporters raise money for it.
    /** Public address: /c/{slug}. Unique across all organizations. */
    slug: text("slug"),
    story: text("story"),
    /** In the public "branding" storage bucket, in the organization's own folder. */
    headerImagePath: text("header_image_path"),
    publicOn: boolean("public_on").notNull().default(false),
    showLeaderboard: boolean("show_leaderboard").notNull().default(true),
    /** Supporter pages wait for staff approval before donors can see them. */
    approvePagesFirst: boolean("approve_pages_first").notNull().default(false),
    /** Always on: birthdays, memorials, personal challenges. No end date shown. */
    yearRound: boolean("year_round").notNull().default(false),
    /** Where gifts through this campaign go. */
    fundId: uuid("fund_id").references(() => funds.id, { onDelete: "set null" }),
  },
  (t) => [
    uniqueIndex("campaigns_org_name_uq").on(t.orgId, t.name),
    uniqueIndex("campaigns_org_code_uq").on(t.orgId, t.code),
    uniqueIndex("campaigns_slug_uq").on(t.slug).where(sql`slug is not null`),
  ],
);

export const appeals = pgTable(
  "appeals",
  {
    ...codingColumns(),
    campaignId: uuid("campaign_id").references(() => campaigns.id, { onDelete: "set null" }),
  },
  (t) => [
    uniqueIndex("appeals_org_name_uq").on(t.orgId, t.name),
    uniqueIndex("appeals_org_code_uq").on(t.orgId, t.code),
    index("appeals_campaign_idx").on(t.campaignId),
  ],
);
