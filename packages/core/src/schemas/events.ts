import { z } from "zod";
import { money, optionalText, shortText } from "./common";
import { MAX_ONLINE_GIFT } from "./integrations";

/** Events and tickets (fundraising, the Mutt Strut stage, milestone 2). */

const slug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]([a-z0-9-]{1,48}[a-z0-9])$/, "Use 3 to 50 lowercase letters, numbers, and dashes. Start and end with a letter or number.");

/** A date and time from a form, like 2027-05-15T09:00. Read in the organization's time zone. */
const localDateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Choose a date and time");

export const eventInput = z.object({
  slug,
  title: shortText(120).min(1, "Give the event a title"),
  description: optionalText(5000),
  startsAt: localDateTime,
  endsAt: localDateTime.nullish(),
  locationName: optionalText(200),
  locationAddress: optionalText(300),
  onlineUrl: z.string().trim().url("Use a full web address, like https://zoom.us/j/123").max(500).nullish().or(z.literal("").transform(() => null)),
  capacity: z.coerce.number().int().min(0).max(100_000).nullish(),
  campaignId: z.string().uuid().nullish(),
  publicOn: z.boolean().default(false),
  askDonation: z.boolean().default(true),
  walkersMakePages: z.boolean().default(false),
  /** In the public "branding" bucket, in the organization's own folder. */
  headerImagePath: z
    .string()
    .regex(/^[0-9a-f-]{36}\/[a-z0-9-]+\.(png|jpe?g|webp)$/, "Upload the image again")
    .nullish(),
});
export type EventInput = z.infer<typeof eventInput>;

export const ticketTypeInput = z
  .object({
    name: shortText(80).min(1, "Name the ticket, like General admission"),
    description: optionalText(500),
    price: money,
    fairMarketValue: money.default("0"),
    quantity: z.coerce.number().int().min(0).max(100_000).nullish(),
    salesStart: localDateTime.nullish(),
    salesEnd: localDateTime.nullish(),
    sortOrder: z.number().int().min(0).max(1000).default(0),
    active: z.boolean().default(true),
  })
  .refine((t) => Number(t.fairMarketValue) <= Number(t.price), { path: ["fairMarketValue"], message: "The value received cannot be more than the price" });
export type TicketTypeInput = z.infer<typeof ticketTypeInput>;

export const eventQuestionInput = z
  .object({
    label: shortText(200).min(1, "Type the question"),
    kind: z.enum(["text", "choice"]),
    choices: z.array(shortText(80).min(1)).max(20).default([]),
    required: z.boolean().default(false),
    sortOrder: z.number().int().min(0).max(1000).default(0),
  })
  .refine((q) => q.kind === "text" || q.choices.length >= 2, { path: ["choices"], message: "Give at least two choices" });
export type EventQuestionInput = z.infer<typeof eventQuestionInput>;

/** A buyer's checkout: who they are, one entry per ticket with that guest's details, and a gift. */
export const eventCheckoutRequest = z.object({
  buyer: z.object({
    name: shortText(120).min(1, "Type your name"),
    email: z.string().trim().toLowerCase().email("Type an email address like name@example.org").max(200),
  }),
  tickets: z
    .array(
      z.object({
        ticketTypeId: z.string().uuid(),
        name: shortText(120).min(1, "Type each guest's name"),
        email: z.string().trim().toLowerCase().email("Type an email address like name@example.org").max(200).nullish().or(z.literal("").transform(() => null)),
        answers: z.record(z.string().uuid(), z.string().trim().max(500)).default({}),
      }),
    )
    .min(1, "Choose at least one ticket")
    .max(20, "Buy 20 tickets or fewer at a time"),
  donation: z.coerce.number().min(0).max(MAX_ONLINE_GIFT).default(0).transform((v) => Math.round(v * 100) / 100),
  coverFee: z.boolean().default(false),
  /** The walk flow (milestone 3): after paying, go straight on to making a fundraising page. */
  makePage: z.boolean().default(false),
  botCheck: z.string().max(4096).optional(),
});
export type EventCheckoutRequest = z.infer<typeof eventCheckoutRequest>;
