ALTER TABLE payment_settings ADD COLUMN bitpay_api text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE payment_settings ADD COLUMN international_visa_image text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE payment_settings ADD COLUMN international_mastercard_image text DEFAULT '' NOT NULL;
