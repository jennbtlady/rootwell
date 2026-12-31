CREATE TYPE "public"."fundraiser_page_status" AS ENUM('pending', 'live', 'hidden');--> statement-breakpoint
CREATE TABLE "fundraiser_pages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"campaign_id" uuid NOT NULL,
	"constituent_id" uuid NOT NULL,
	"owner_user_id" uuid,
	"team_id" uuid,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"story" text,
	"photo_path" text,
	"goal_amount" numeric(12, 2),
	"status" "fundraiser_page_status" DEFAULT 'live' NOT NULL,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid
);
--> statement-breakpoint
CREATE TABLE "fundraiser_teams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"campaign_id" uuid NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"story" text,
	"goal_amount" numeric(12, 2),
	"captain_user_id" uuid,
	"status" "fundraiser_page_status" DEFAULT 'live' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid
);
--> statement-breakpoint
ALTER TABLE "campaigns" ADD COLUMN "slug" text;--> statement-breakpoint
ALTER TABLE "campaigns" ADD COLUMN "story" text;--> statement-breakpoint
ALTER TABLE "campaigns" ADD COLUMN "header_image_path" text;--> statement-breakpoint
ALTER TABLE "campaigns" ADD COLUMN "public_on" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "campaigns" ADD COLUMN "show_leaderboard" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "campaigns" ADD COLUMN "approve_pages_first" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "campaigns" ADD COLUMN "year_round" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "campaigns" ADD COLUMN "fund_id" uuid;--> statement-breakpoint
ALTER TABLE "gifts" ADD COLUMN "fundraiser_page_id" uuid;--> statement-breakpoint
ALTER TABLE "recurring_plans" ADD COLUMN "fundraiser_page_id" uuid;--> statement-breakpoint
ALTER TABLE "fundraiser_pages" ADD CONSTRAINT "fundraiser_pages_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fundraiser_pages" ADD CONSTRAINT "fundraiser_pages_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fundraiser_pages" ADD CONSTRAINT "fundraiser_pages_constituent_id_constituents_id_fk" FOREIGN KEY ("constituent_id") REFERENCES "public"."constituents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fundraiser_pages" ADD CONSTRAINT "fundraiser_pages_team_id_fundraiser_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."fundraiser_teams"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fundraiser_teams" ADD CONSTRAINT "fundraiser_teams_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fundraiser_teams" ADD CONSTRAINT "fundraiser_teams_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "fundraiser_pages_slug_uq" ON "fundraiser_pages" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "fundraiser_pages_campaign_idx" ON "fundraiser_pages" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "fundraiser_pages_owner_idx" ON "fundraiser_pages" USING btree ("owner_user_id");--> statement-breakpoint
CREATE INDEX "fundraiser_pages_team_idx" ON "fundraiser_pages" USING btree ("team_id");--> statement-breakpoint
CREATE UNIQUE INDEX "fundraiser_teams_slug_uq" ON "fundraiser_teams" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "fundraiser_teams_campaign_idx" ON "fundraiser_teams" USING btree ("campaign_id");--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_fund_id_funds_id_fk" FOREIGN KEY ("fund_id") REFERENCES "public"."funds"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "campaigns_slug_uq" ON "campaigns" USING btree ("slug") WHERE slug is not null;--> statement-breakpoint
CREATE INDEX "gifts_fundraiser_page_idx" ON "gifts" USING btree ("fundraiser_page_id");