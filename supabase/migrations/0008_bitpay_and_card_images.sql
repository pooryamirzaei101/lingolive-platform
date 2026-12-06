ALTER TABLE payment_settings ADD COLUMN IF NOT EXISTS bitpay_api text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE payment_settings ADD COLUMN IF NOT EXISTS international_visa_image text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE payment_settings ADD COLUMN IF NOT EXISTS international_mastercard_image text DEFAULT '' NOT NULL;
