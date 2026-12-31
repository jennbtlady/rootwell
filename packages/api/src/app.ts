import { Hono } from "hono";
import type { ApiEnv } from "./env";
import { requireUser } from "./auth";
import { me } from "./routes/me";
import { orgs } from "./routes/orgs";
import { coding } from "./routes/coding";
import { constituents } from "./routes/constituents";
import { giftRoutes } from "./routes/gifts";
import { dedupe } from "./routes/dedupe";
import { imports } from "./routes/imports";
import { reporting } from "./routes/reporting";
import { integrationRoutes } from "./routes/integrations";
import { donationRoutes } from "./routes/donations";
import { peerRoutes } from "./routes/peer";
import { peerPublic } from "./routes/peer-public";
import { supporterRoutes } from "./routes/supporter";
import { eventRoutes } from "./routes/events";
import { auctionRoutes } from "./routes/auction";
import { eventsPublic } from "./routes/events-public";
import { webhooks } from "./routes/webhooks";
import { publicGive } from "./routes/public-give";
import { stripeSim } from "./routes/stripe-sim";
import { billingRoutes, billingSim, billingWebhook, readOnlyGuard } from "./routes/billing";
import { accountRoutes } from "./routes/account";
import { cronRoutes, trackActivity } from "./routes/cron";
import { handleApiError } from "./errors";
import { requireModule } from "./modules";

/**
 * The whole HTTP API. Mounted in apps/web at /api/v1 and, later, called by apps/mobile
 * through the typed client in ./client.ts. Keep handlers thin: validate, open withRls(),
 * call core, return JSON.
 */
export const app = new Hono<ApiEnv>()
  .basePath("/api/v1")
  .get("/health", (c) => c.json({ ok: true }))
  // No sign-in: signatures, public pages, and the test-mode Stripe stand-in.
  .route("/webhooks", webhooks)
  .route("/public", publicGive)
  .route("/public", peerPublic)
  .route("/public", eventsPublic)
  .route("/stripe-sim", stripeSim)
  .route("/webhooks", billingWebhook)
  .route("/billing-sim", billingSim)
  .route("/cron", cronRoutes)
  .use("*", requireUser)
  .use("/orgs/:orgId/*", readOnlyGuard)
  .use("/orgs/:orgId", readOnlyGuard)
  .use("/orgs/:orgId/*", trackActivity)
  .use("/orgs/:orgId", trackActivity)
  // Giving pages and taking payments are the Donations module (fundraising Phase 1).
  // Disconnecting Stripe stays open, so an organization can always remove access.
  .use("/orgs/:orgId/donation-pages", requireModule("donations"))
  .use("/orgs/:orgId/donation-pages/*", requireModule("donations"))
  .use("/orgs/:orgId/integrations/stripe/connect", requireModule("donations"))
  .use("/orgs/:orgId/integrations/stripe/complete", requireModule("donations"))
  .use("/orgs/:orgId/integrations/stripe/simulate-payout", requireModule("donations"))
  .use("/orgs/:orgId/animals", requireModule("donations"))
  .use("/orgs/:orgId/animals/*", requireModule("donations"))
  .use("/orgs/:orgId/receipts", requireModule("donations"))
  // People raising money for you (the Mutt Strut stage).
  .use("/orgs/:orgId/peer/*", requireModule("peer_fundraising"))
  // Events and tickets (milestone 2).
  .use("/orgs/:orgId/events", requireModule("events"))
  .use("/orgs/:orgId/events/*", requireModule("events"))
  // The live auction (docs/fundraising/live-auction.md).
  .use("/orgs/:orgId/events/:eventId/auction", requireModule("auction"))
  .use("/orgs/:orgId/auctions/*", requireModule("auction"))
  .use("/orgs/:orgId/auction-bidders/*", requireModule("auction"))
  .use("/orgs/:orgId/auction-pledges/*", requireModule("auction"))
  .route("/me", me)
  .route("/orgs", orgs)
  .route("/orgs", coding)
  .route("/orgs", constituents)
  .route("/orgs", giftRoutes)
  .route("/orgs", dedupe)
  .route("/orgs", imports)
  .route("/orgs", reporting)
  .route("/orgs", integrationRoutes)
  .route("/orgs", donationRoutes)
  .route("/orgs", peerRoutes)
  .route("/orgs", eventRoutes)
  .route("/orgs", auctionRoutes)
  // A supporter's own fundraising pages. Signed in, but not a member of any organization.
  .route("/supporter", supporterRoutes)
  .route("/orgs", billingRoutes)
  .route("/orgs", accountRoutes)
  .onError(handleApiError);

export type AppType = typeof app;
