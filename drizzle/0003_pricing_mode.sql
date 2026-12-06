ALTER TABLE `products` ADD `pricing_mode` text DEFAULT 'percent' NOT NULL;--> statement-breakpoint
ALTER TABLE `products` ADD `material_multiplier` real DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `products` ADD `labor_multiplier` real DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `settings` ADD `pricing_mode` text DEFAULT 'multiplier' NOT NULL;--> statement-breakpoint
ALTER TABLE `settings` ADD `material_multiplier` real DEFAULT 3 NOT NULL;--> statement-breakpoint
ALTER TABLE `settings` ADD `labor_multiplier` real DEFAULT 1 NOT NULL;