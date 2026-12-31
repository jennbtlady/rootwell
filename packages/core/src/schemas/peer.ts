import { z } from "zod";
import { isoDate, money, optionalText, shortText } from "./common";
import { MAX_ONLINE_GIFT } from "./integrations";

/**
 * People raising money for you (fundraising, the Mutt Strut stage): what staff set on a
 * campaign's public side, and what supporters send when they make or edit their page.
 */

const slug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]([a-z0-9-]{1,48}[a-z0-9])$/, "Use 3 to 50 lowercase letters, numbers, and dashes. Start and end with a letter or number.");

/** Image paths in the public "branding" bucket: the organization's folder, then the file. */
const imagePath = z
  .string()
  .regex(/^[0-9a-f-]{36}\/[a-z0-9-]+\.(png|jpe?g|webp)$/, "Upload the image again")
  .nullish();

export const campaignPublicInput = z.object({
  slug: slug.nullish(),
  story: optionalText(5000),
  headerImagePath: imagePath,
  publicOn: z.boolean(),
  showLeaderboard: z.boolean().default(true),
  approvePagesFirst: z.boolean().default(false),
  yearRound: z.boolean().default(false),
  fundId: z.string().uuid().nullish(),
  goalAmount: money.nullish(),
  startsOn: isoDate.nullish(),
  endsOn: isoDate.nullish(),
});
export type CampaignPublicInput = z.infer<typeof campaignPublicInput>;

const goal = z.coerce
  .number()
  .min(1, "A goal is at least $1")
  .max(MAX_ONLINE_GIFT * 10, "That goal is too large")
  .transform((v) => Math.round(v))
  .nullish();

/** A supporter making their page. Their name becomes (or matches) a donor record. */
export const supporterPageInput = z.object({
  firstName: shortText(80).min(1, "Type your first name"),
  lastName: shortText(80).min(1, "Type your last name"),
  title: shortText(120).min(1, "Give your page a title"),
  story: optionalText(5000),
  goal,
  photoPath: imagePath,
  /** Join an existing team, or start a new one by name. */
  joinTeamId: z.string().uuid().nullish(),
  newTeamName: optionalText(80),
});
export type SupporterPageInput = z.infer<typeof supporterPageInput>;

export const supporterPageEdit = z.object({
  title: shortText(120).min(1, "Give your page a title"),
  story: optionalText(5000),
  goal,
  photoPath: imagePath,
});
export type SupporterPageEdit = z.infer<typeof supporterPageEdit>;

export const supporterTeamChoice = z.object({
  joinTeamId: z.string().uuid().nullish(),
  newTeamName: optionalText(80),
});

export const teamEdit = z.object({
  name: shortText(80).min(1, "Give the team a name"),
  story: optionalText(2000),
  goal,
});

/** Staff changing a supporter page: approve, hide, put back, or fix its words. */
export const staffPageEdit = z.object({
  status: z.enum(["pending", "live", "hidden"]).optional(),
  title: shortText(120).min(1).optional(),
  story: optionalText(5000).optional(),
  goal: goal.optional(),
});

export const staffTeamEdit = z.object({
  status: z.enum(["pending", "live", "hidden"]).optional(),
  name: shortText(80).min(1).optional(),
});

/** A donor giving through a campaign, a supporter page or a team page. One-time gifts only. */
export const campaignCheckoutRequest = z.object({
  amount: z.coerce
    .number()
    .min(1, "The smallest gift is $1")
    .max(MAX_ONLINE_GIFT, `The largest online gift is $${MAX_ONLINE_GIFT.toLocaleString("en-US")}`)
    .transform((v) => Math.round(v * 100) / 100),
  coverFee: z.boolean().default(false),
  fundraiserSlug: z.string().max(60).nullish(),
  teamSlug: z.string().max(60).nullish(),
  message: z.string().trim().max(500, "Keep the message under 500 characters").nullish(),
  botCheck: z.string().max(4096).optional(),
});
export type CampaignCheckoutRequest = z.infer<typeof campaignCheckoutRequest>;

/** "Riley's walk for the animals" to riley-s-walk-for-the-animals-k3f9. */
export function slugWithSuffix(text: string, suffix: string): string {
  const base = text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/g, "");
  return `${base || "page"}-${suffix}`;
}
