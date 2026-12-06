ALTER TABLE payment_settings ADD COLUMN IF NOT EXISTS iran_provider text DEFAULT 'zarinpal' NOT NULL;
--> statement-breakpoint
ALTER TABLE payment_settings ADD COLUMN IF NOT EXISTS zibal_merchant text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE payment_settings ADD COLUMN IF NOT EXISTS international_provider text DEFAULT 'stripe' NOT NULL;
--> statement-breakpoint
ALTER TABLE payment_settings ADD COLUMN IF NOT EXISTS paypal_client_id text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE payment_settings ADD COLUMN IF NOT EXISTS paypal_secret text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE payment_settings ADD COLUMN IF NOT EXISTS paypal_mode text DEFAULT 'sandbox' NOT NULL;
