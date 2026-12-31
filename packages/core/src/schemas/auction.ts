import { z } from "zod";
import { money, optionalText, shortText } from "./common";

/** The live auction (docs/fundraising/live-auction.md). */

export const auctionSettingsInput = z.object({
  payMode: z.enum(["card_on_file", "winner_confirms", "desk"]),
  numberMode: z.enum(["sequence", "manual"]),
  cardRequired: z.boolean(),
  nextNumber: z.coerce.number().int().min(1).max(99_999).optional(),
});
export type AuctionSettingsInput = z.infer<typeof auctionSettingsInput>;

export const auctionStatusInput = z.object({ status: z.enum(["setup", "open", "closed"]) });

export const bidderInput = z.object({
  name: shortText(120).min(1, "Type the bidder's name"),
  email: z.string().trim().toLowerCase().email("Type an email address like name@example.org").max(200).nullish().or(z.literal("").transform(() => null)),
  /** Needed when numbers are typed by staff; otherwise the next number is given out. */
  number: z.coerce.number().int().min(1, "Use a number from 1 to 99999").max(99_999, "Use a number from 1 to 99999").nullish(),
  attendeeId: z.string().uuid().nullish(),
});
export type BidderInput = z.infer<typeof bidderInput>;

export const auctionItemInput = z.object({
  lotNumber: optionalText(20),
  name: shortText(160).min(1, "Name the item"),
  description: optionalText(2000),
  photoPath: z
    .string()
    .regex(/^[0-9a-f-]{36}\/[a-z0-9-]+\.(png|jpe?g|webp)$/, "Upload the photo again")
    .nullish(),
  donatedBy: optionalText(160),
  fairMarketValue: money.default("0"),
  openingBid: money.nullish(),
});
export type AuctionItemInput = z.infer<typeof auctionItemInput>;

export const itemOrderInput = z.object({ itemIds: z.array(z.string().uuid()).min(1).max(1000) });

/** The recorder: who won and for how much. Both empty clears the result. */
export const recordResultInput = z.object({
  bidderNumber: z.coerce.number().int().min(1).max(99_999).nullish(),
  amount: money.nullish(),
  skipped: z.boolean().optional(),
});

export const pledgeInput = z.object({
  bidderNumber: z.coerce.number().int().min(1, "Type a bidder number").max(99_999),
  amount: money.refine((v) => Number(v) > 0, "Enter an amount greater than zero"),
  levelLabel: optionalText(120),
});
