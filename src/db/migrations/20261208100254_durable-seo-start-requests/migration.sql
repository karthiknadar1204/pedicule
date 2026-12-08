ALTER TABLE "seo_intakes" ADD COLUMN "start_requests" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "seo_reviews" ADD COLUMN "start_requests" jsonb DEFAULT '[]' NOT NULL;