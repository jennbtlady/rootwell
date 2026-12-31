CREATE TYPE "public"."auction_checkout_status" AS ENUM('waiting', 'paid', 'declined', 'canceled');--> statement-breakpoint
CREATE TYPE "public"."auction_number_mode" AS ENUM('sequence', 'manual');--> statement-breakpoint
CREATE TYPE "public"."auction_pay_method" AS ENUM('card', 'link', 'desk');--> statement-breakpoint
CREATE TYPE "public"."auction_pay_mode" AS ENUM('card_on_file', 'winner_confirms', 'desk');--> statement-breakpoint
CREATE TYPE "public"."auction_status" AS ENUM('setup', 'open', 'closed', 'checked_out');--> statement-breakpoint
CREATE TABLE "auction_bidders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"auction_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"constituent_id" uuid,
	"attendee_id" uuid,
	"name" text NOT NULL,
	"email" text,
	"stripe_customer_id" text,
	"stripe_payment_method_id" text,
	"card_label" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid
);
--> statement-breakpoint
CREATE TABLE "auction_checkouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"auction_id" uuid NOT NULL,
	"bidder_id" uuid NOT NULL,
	"total" numeric(12, 2) NOT NULL,
	"fair_market_value" numeric(12, 2) NOT NULL,
	"status" "auction_checkout_status" DEFAULT 'waiting' NOT NULL,
	"method" "auction_pay_method",
	"stripe_payment_intent_id" text,
	"checkout_session_id" text,
	"gift_id" uuid,
	"paid_at" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid
);
--> statement-breakpoint
CREATE TABLE "auction_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"auction_id" uuid NOT NULL,
	"lot_number" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"photo_path" text,
	"donated_by" text,
	"fair_market_value" numeric(12, 2) DEFAULT 0 NOT NULL,
	"opening_bid" numeric(12, 2),
	"winning_bidder_id" uuid,
	"winning_amount" numeric(12, 2),
	"sold_at" timestamp with time zone,
	"skipped" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid
);
--> statement-breakpoint
CREATE TABLE "auction_pledges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"auction_id" uuid NOT NULL,
	"bidder_id" uuid NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"level_label" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid
);
--> statement-breakpoint
CREATE TABLE "auctions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"pay_mode" "auction_pay_mode" DEFAULT 'card_on_file' NOT NULL,
	"number_mode" "auction_number_mode" DEFAULT 'sequence' NOT NULL,
	"card_required" boolean DEFAULT false NOT NULL,
	"next_number" integer DEFAULT 101 NOT NULL,
	"status" "auction_status" DEFAULT 'setup' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid
);
--> statement-breakpoint
ALTER TABLE "gifts" ADD COLUMN "auction_checkout_id" uuid;--> statement-breakpoint
ALTER TABLE "auction_bidders" ADD CONSTRAINT "auction_bidders_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auction_bidders" ADD CONSTRAINT "auction_bidders_auction_id_auctions_id_fk" FOREIGN KEY ("auction_id") REFERENCES "public"."auctions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auction_bidders" ADD CONSTRAINT "auction_bidders_constituent_id_constituents_id_fk" FOREIGN KEY ("constituent_id") REFERENCES "public"."constituents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auction_bidders" ADD CONSTRAINT "auction_bidders_attendee_id_event_attendees_id_fk" FOREIGN KEY ("attendee_id") REFERENCES "public"."event_attendees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auction_checkouts" ADD CONSTRAINT "auction_checkouts_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auction_checkouts" ADD CONSTRAINT "auction_checkouts_auction_id_auctions_id_fk" FOREIGN KEY ("auction_id") REFERENCES "public"."auctions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auction_checkouts" ADD CONSTRAINT "auction_checkouts_bidder_id_auction_bidders_id_fk" FOREIGN KEY ("bidder_id") REFERENCES "public"."auction_bidders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auction_items" ADD CONSTRAINT "auction_items_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auction_items" ADD CONSTRAINT "auction_items_auction_id_auctions_id_fk" FOREIGN KEY ("auction_id") REFERENCES "public"."auctions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auction_items" ADD CONSTRAINT "auction_items_winning_bidder_id_auction_bidders_id_fk" FOREIGN KEY ("winning_bidder_id") REFERENCES "public"."auction_bidders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auction_pledges" ADD CONSTRAINT "auction_pledges_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auction_pledges" ADD CONSTRAINT "auction_pledges_auction_id_auctions_id_fk" FOREIGN KEY ("auction_id") REFERENCES "public"."auctions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auction_pledges" ADD CONSTRAINT "auction_pledges_bidder_id_auction_bidders_id_fk" FOREIGN KEY ("bidder_id") REFERENCES "public"."auction_bidders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auctions" ADD CONSTRAINT "auctions_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auctions" ADD CONSTRAINT "auctions_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "auction_bidders_number_uq" ON "auction_bidders" USING btree ("auction_id","number");--> statement-breakpoint
CREATE INDEX "auction_bidders_attendee_idx" ON "auction_bidders" USING btree ("attendee_id");--> statement-breakpoint
CREATE UNIQUE INDEX "auction_checkouts_bidder_uq" ON "auction_checkouts" USING btree ("auction_id","bidder_id");--> statement-breakpoint
CREATE INDEX "auction_items_auction_idx" ON "auction_items" USING btree ("auction_id","sort_order");--> statement-breakpoint
CREATE INDEX "auction_pledges_auction_idx" ON "auction_pledges" USING btree ("auction_id");--> statement-breakpoint
CREATE UNIQUE INDEX "auctions_event_uq" ON "auctions" USING btree ("event_id");