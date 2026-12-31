import { systemClaims, withRls } from "@maple/db";
import { resolvedReceipts } from "@maple/core";
import { getReceiptSettings, ticketView } from "@maple/core/services";
import { getDb } from "../db";
import { signTicketLink } from "../integrations/crypto";
import { getMailer, textToHtml } from "./mailer";

const appOrigin = () => process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

/**
 * The buyer's tickets (events, milestone 2): when and where, each guest's name, and a private
 * link to the tickets with their QR codes for check-in. From the organization's name. The
 * receipt for any money is the separate automatic receipt. Never throws.
 */
export async function sendTicketEmail(orgId: string, orderId: string): Promise<"sent" | "failed" | "none"> {
  try {
    const claims = systemClaims(orgId);
    const [t, r] = await withRls(getDb(), claims, (tx) => Promise.all([ticketView(tx, orgId, orderId), getReceiptSettings(tx, orgId)]));
    if (!t || t.status !== "paid") return "none";
    const when = new Date(t.startsAt).toLocaleString("en-US", { timeZone: t.timezone, weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
    const where = [t.locationName, t.locationAddress].filter(Boolean).join(", ") || (t.onlineUrl ? `Online: ${t.onlineUrl}` : null);
    const link = `${appOrigin()}/tickets/${signTicketLink({ orgId, orderId })}`;
    const text = [
      `Hi ${t.buyerName.split(/\s+/)[0]},`,
      `You're registered for ${t.title}.`,
      [`When: ${when}`, where ? `Where: ${where}` : null].filter(Boolean).join("\n"),
      `Tickets:\n${t.tickets.map((x) => `- ${x.name} (${x.ticketType})`).join("\n")}`,
      `Show your tickets at the door. Each has a code to scan: ${link}`,
      t.walkersMakePages && t.campaignSlug ? `Raising money too? Start or find your page: ${appOrigin()}/c/${t.campaignSlug}` : null,
      `See you there. ${t.orgName}`,
    ]
      .filter(Boolean)
      .join("\n\n");
    const replyTo = r ? (resolvedReceipts(r.settings, r.org).replyTo ?? undefined) : undefined;
    await getMailer().send({ to: t.buyerEmail, subject: `Your tickets for ${t.title}`, text, html: textToHtml(text), fromName: t.orgName, replyTo });
    return "sent";
  } catch {
    return "failed";
  }
}
