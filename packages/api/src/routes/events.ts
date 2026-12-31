import { Hono } from "hono";
import { z } from "zod";
import { withRls } from "@maple/db";
import { eventInput, eventQuestionInput, ticketTypeInput, toCsv } from "@maple/core";
import { checkIn, deleteQuestion, deleteTicketType, eventReport, getEvent, guestList, listEvents, saveEvent, saveQuestion, saveTicketType } from "@maple/core/services";
import type { ApiEnv } from "../env";
import { getDb } from "../db";
import { validate } from "../validate";

const orgParam = z.object({ orgId: z.string().uuid() });
const idParam = orgParam.extend({ id: z.string().uuid() });
const subParam = idParam.extend({ subId: z.string().uuid() });
const NO = { error: "Only owners and admins can change events." } as const;
const SAVE = {
  forbidden: [NO.error, 403],
  not_found: ["Not found", 404],
  slug_taken: ["That web address is already in use. Try another.", 409],
  bad_campaign: ["Choose one of your campaigns.", 400],
  bad_image: ["Upload the image again.", 400],
} as const;

/**
 * Events, the staff side (milestone 2): set up events, tickets and questions; see the guest
 * list; check people in; and the event's numbers. Gated to the events module in app.ts.
 */
export const eventRoutes = new Hono<ApiEnv>()
  .get("/:orgId/events", validate("param", orgParam), async (c) => {
    const { orgId } = c.req.valid("param");
    return c.json({ items: await withRls(getDb(), c.get("claims"), (tx) => listEvents(tx, orgId)) });
  })
  .post("/:orgId/events", validate("param", orgParam), validate("json", eventInput), async (c) => {
    const { orgId } = c.req.valid("param");
    const r = await withRls(getDb(), c.get("claims"), (tx) => saveEvent(tx, orgId, null, c.req.valid("json")));
    if (!r.ok) return c.json({ error: SAVE[r.reason][0] }, SAVE[r.reason][1]);
    return c.json({ id: r.id }, 201);
  })
  .get("/:orgId/events/:id", validate("param", idParam), async (c) => {
    const { orgId, id } = c.req.valid("param");
    const e = await withRls(getDb(), c.get("claims"), (tx) => getEvent(tx, orgId, id));
    return e ? c.json(e) : c.json({ error: "Not found" }, 404);
  })
  .put("/:orgId/events/:id", validate("param", idParam), validate("json", eventInput), async (c) => {
    const { orgId, id } = c.req.valid("param");
    const r = await withRls(getDb(), c.get("claims"), (tx) => saveEvent(tx, orgId, id, c.req.valid("json")));
    if (!r.ok) return c.json({ error: SAVE[r.reason][0] }, SAVE[r.reason][1]);
    return c.json({ ok: true });
  })
  .post("/:orgId/events/:id/tickets", validate("param", idParam), validate("json", ticketTypeInput), async (c) => {
    const { orgId, id } = c.req.valid("param");
    const r = await withRls(getDb(), c.get("claims"), (tx) => saveTicketType(tx, orgId, id, null, c.req.valid("json")));
    return r.ok ? c.json({ id: r.id }, 201) : c.json(NO, 403);
  })
  .put("/:orgId/events/:id/tickets/:subId", validate("param", subParam), validate("json", ticketTypeInput), async (c) => {
    const { orgId, id, subId } = c.req.valid("param");
    const r = await withRls(getDb(), c.get("claims"), (tx) => saveTicketType(tx, orgId, id, subId, c.req.valid("json")));
    return r.ok ? c.json({ ok: true }) : c.json(NO, 403);
  })
  .delete("/:orgId/events/:id/tickets/:subId", validate("param", subParam), async (c) => {
    const { orgId, subId } = c.req.valid("param");
    const r = await withRls(getDb(), c.get("claims"), (tx) => deleteTicketType(tx, orgId, subId));
    if (r === "sold") return c.json({ error: "Some of these tickets are sold, so the ticket stays. Turn it off instead." }, 409);
    return r === "ok" ? c.body(null, 204) : c.json({ error: "Not found" }, 404);
  })
  .post("/:orgId/events/:id/questions", validate("param", idParam), validate("json", eventQuestionInput), async (c) => {
    const { orgId, id } = c.req.valid("param");
    const r = await withRls(getDb(), c.get("claims"), (tx) => saveQuestion(tx, orgId, id, null, c.req.valid("json")));
    return r.ok ? c.json({ id: r.id }, 201) : c.json(NO, 403);
  })
  .put("/:orgId/events/:id/questions/:subId", validate("param", subParam), validate("json", eventQuestionInput), async (c) => {
    const { orgId, id, subId } = c.req.valid("param");
    const r = await withRls(getDb(), c.get("claims"), (tx) => saveQuestion(tx, orgId, id, subId, c.req.valid("json")));
    return r.ok ? c.json({ ok: true }) : c.json(NO, 403);
  })
  .delete("/:orgId/events/:id/questions/:subId", validate("param", subParam), async (c) => {
    const { orgId, subId } = c.req.valid("param");
    const ok = await withRls(getDb(), c.get("claims"), (tx) => deleteQuestion(tx, orgId, subId));
    return ok ? c.body(null, 204) : c.json({ error: "Not found" }, 404);
  })
  .get("/:orgId/events/:id/guests", validate("param", idParam), validate("query", z.object({ q: z.string().max(100).optional(), format: z.enum(["json", "csv"]).default("json") })), async (c) => {
    const { orgId, id } = c.req.valid("param");
    const { q, format } = c.req.valid("query");
    const [event, guests] = await withRls(getDb(), c.get("claims"), (tx) => Promise.all([getEvent(tx, orgId, id), guestList(tx, orgId, id, q)]));
    if (!event) return c.json({ error: "Not found" }, 404);
    if (format === "json") return c.json({ items: guests.map(({ code: _c, ...g }) => g) });
    const columns = [
      { key: "name", label: "Guest" },
      { key: "email", label: "Email" },
      { key: "ticketType", label: "Ticket" },
      { key: "buyerName", label: "Bought by" },
      ...event.questions.map((qq) => ({ key: `q_${qq.id}`, label: qq.label })),
      { key: "checkedIn", label: "Checked in" },
    ];
    const rows = guests.map((g) => ({
      ...g,
      ...Object.fromEntries(event.questions.map((qq) => [`q_${qq.id}`, g.answers[qq.id] ?? ""])),
      checkedIn: g.checkedInAt ? "Yes" : "",
    }));
    return c.body(toCsv(columns, rows), 200, { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="guests-${event.slug}.csv"` });
  })
  .post("/:orgId/events/:id/checkin", validate("param", idParam), validate("json", z.object({ attendeeId: z.string().uuid().optional(), code: z.string().max(40).optional(), undo: z.boolean().default(false) })), async (c) => {
    const { orgId, id } = c.req.valid("param");
    const { attendeeId, code, undo } = c.req.valid("json");
    if (!attendeeId && !code) return c.json({ error: "Choose a guest or scan a ticket." }, 400);
    const claims = c.get("claims");
    const g = await withRls(getDb(), claims, (tx) => checkIn(tx, orgId, id, { id: attendeeId, code }, undo, claims.sub));
    if (!g) return c.json({ error: "That ticket is not for this event." }, 404);
    const { code: _c, ...guest } = g;
    return c.json(guest);
  })
  .get("/:orgId/events/:id/report", validate("param", idParam), async (c) => {
    const { orgId, id } = c.req.valid("param");
    return c.json(await withRls(getDb(), c.get("claims"), (tx) => eventReport(tx, orgId, id)));
  });
