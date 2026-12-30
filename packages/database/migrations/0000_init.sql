CREATE TABLE `application_settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `cash_games` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`key` text NOT NULL,
	`currency` text,
	`betting_type` text NOT NULL,
	`small_blind` integer NOT NULL,
	`big_blind` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cash_games_key_unique` ON `cash_games` (`key`);--> statement-breakpoint
CREATE TABLE `cash_table_sessions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`session_id` integer NOT NULL,
	`cash_game_id` integer NOT NULL,
	`table_name` text NOT NULL,
	`started_at` integer NOT NULL,
	`ended_at` integer NOT NULL,
	`hand_count` integer NOT NULL,
	`net` integer NOT NULL,
	`unknown_results` integer NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `playing_sessions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`cash_game_id`) REFERENCES `cash_games`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cash_table_sessions_unique_idx` ON `cash_table_sessions` (`session_id`,`cash_game_id`,`table_name`);--> statement-breakpoint
CREATE TABLE `hand_actions` (
	`hand_id` integer NOT NULL,
	`sequence` integer NOT NULL,
	`street` text NOT NULL,
	`player_id` integer NOT NULL,
	`type` text NOT NULL,
	`amount` integer NOT NULL,
	`to_amount` integer,
	`all_in` integer NOT NULL,
	PRIMARY KEY(`hand_id`, `sequence`),
	FOREIGN KEY (`hand_id`) REFERENCES `hands`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `hand_players` (
	`hand_id` integer NOT NULL,
	`seat` integer NOT NULL,
	`player_id` integer NOT NULL,
	`dealt_in` integer NOT NULL,
	`position` text,
	`starting_stack` integer NOT NULL,
	`ending_stack` integer,
	`bounty` integer,
	`cards` text,
	`card_source` text,
	`invested` integer NOT NULL,
	`collected` integer NOT NULL,
	`net` integer,
	PRIMARY KEY(`hand_id`, `seat`),
	FOREIGN KEY (`hand_id`) REFERENCES `hands`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `hand_players_player_idx` ON `hand_players` (`player_id`);--> statement-breakpoint
CREATE TABLE `hand_pots` (
	`hand_id` integer NOT NULL,
	`kind` text NOT NULL,
	`pot_index` integer NOT NULL,
	`amount` integer NOT NULL,
	PRIMARY KEY(`hand_id`, `kind`, `pot_index`),
	FOREIGN KEY (`hand_id`) REFERENCES `hands`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `hand_raw` (
	`hand_id` integer PRIMARY KEY NOT NULL,
	`raw` text NOT NULL,
	FOREIGN KEY (`hand_id`) REFERENCES `hands`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `hands` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`ps_hand_id` text NOT NULL,
	`import_file_id` integer,
	`format` text NOT NULL,
	`cash_game_id` integer,
	`tournament_id` integer,
	`played_at` integer NOT NULL,
	`timestamp_raw` text NOT NULL,
	`table_name` text NOT NULL,
	`max_seats` integer NOT NULL,
	`button_seat` integer NOT NULL,
	`is_zoom` integer NOT NULL,
	`level` text,
	`small_blind` integer NOT NULL,
	`big_blind` integer NOT NULL,
	`ante` integer NOT NULL,
	`hero_player_id` integer NOT NULL,
	`hero_cards` text NOT NULL,
	`hero_position` text,
	`hero_net` integer,
	`player_count` integer NOT NULL,
	`board` text NOT NULL,
	`second_board` text,
	`total_pot` integer NOT NULL,
	`rake` integer NOT NULL,
	`has_showdown` integer NOT NULL,
	`warnings` text NOT NULL,
	`preflop_decision` integer NOT NULL,
	`vpip` integer NOT NULL,
	`pfr` integer NOT NULL,
	`three_bet_chance` integer NOT NULL,
	`three_bet` integer NOT NULL,
	`saw_flop` integer NOT NULL,
	`c_bet_chance` integer NOT NULL,
	`c_bet` integer NOT NULL,
	`went_to_showdown` integer NOT NULL,
	`won_at_showdown` integer NOT NULL,
	`postflop_aggressive` integer NOT NULL,
	`postflop_calls` integer NOT NULL,
	FOREIGN KEY (`import_file_id`) REFERENCES `import_files`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`cash_game_id`) REFERENCES `cash_games`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tournament_id`) REFERENCES `tournaments`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`hero_player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `hands_ps_hand_id_unique` ON `hands` (`ps_hand_id`);--> statement-breakpoint
CREATE INDEX `hands_played_at_idx` ON `hands` (`played_at`);--> statement-breakpoint
CREATE INDEX `hands_format_played_at_idx` ON `hands` (`format`,`played_at`);--> statement-breakpoint
CREATE INDEX `hands_cash_game_idx` ON `hands` (`cash_game_id`,`played_at`);--> statement-breakpoint
CREATE INDEX `hands_tournament_idx` ON `hands` (`tournament_id`,`played_at`);--> statement-breakpoint
CREATE INDEX `hands_position_idx` ON `hands` (`hero_position`);--> statement-breakpoint
CREATE TABLE `import_errors` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`file_id` integer NOT NULL,
	`ps_hand_id` text,
	`line` integer NOT NULL,
	`code` text NOT NULL,
	`message` text NOT NULL,
	`raw` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`file_id`) REFERENCES `import_files`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `import_errors_file_idx` ON `import_errors` (`file_id`);--> statement-breakpoint
CREATE INDEX `import_errors_hand_idx` ON `import_errors` (`ps_hand_id`);--> statement-breakpoint
CREATE TABLE `import_files` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`path` text NOT NULL,
	`size` integer NOT NULL,
	`modified_at` integer NOT NULL,
	`sha256` text,
	`imported_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `import_files_path_unique` ON `import_files` (`path`);--> statement-breakpoint
CREATE INDEX `import_files_sha256_idx` ON `import_files` (`sha256`);--> statement-breakpoint
CREATE TABLE `import_jobs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`file_id` integer NOT NULL,
	`status` text NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`enqueued_at` integer NOT NULL,
	`started_at` integer,
	`finished_at` integer,
	`imported` integer DEFAULT 0 NOT NULL,
	`duplicates` integer DEFAULT 0 NOT NULL,
	`skipped` integer DEFAULT 0 NOT NULL,
	`errors` integer DEFAULT 0 NOT NULL,
	`message` text,
	FOREIGN KEY (`file_id`) REFERENCES `import_files`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `import_jobs_status_idx` ON `import_jobs` (`status`,`enqueued_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `import_jobs_queued_idx` ON `import_jobs` (`file_id`) WHERE status = 'queued';--> statement-breakpoint
CREATE TABLE `players` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `players_name_unique` ON `players` (`name`);--> statement-breakpoint
CREATE TABLE `playing_sessions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text,
	`started_at` integer NOT NULL,
	`ended_at` integer NOT NULL,
	`hand_count` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `playing_sessions_started_idx` ON `playing_sessions` (`started_at`);--> statement-breakpoint
CREATE TABLE `session_corrections` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`kind` text NOT NULL,
	`hand_id` integer NOT NULL,
	`from_hand_id` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`hand_id`) REFERENCES `hands`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`from_hand_id`) REFERENCES `hands`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `session_hands` (
	`hand_id` integer PRIMARY KEY NOT NULL,
	`session_id` integer NOT NULL,
	FOREIGN KEY (`hand_id`) REFERENCES `hands`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`session_id`) REFERENCES `playing_sessions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `session_hands_session_idx` ON `session_hands` (`session_id`);--> statement-breakpoint
CREATE TABLE `tournament_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`hand_id` integer NOT NULL,
	`tournament_id` integer NOT NULL,
	`kind` text NOT NULL,
	`place` integer,
	`amount` integer,
	`currency` text,
	FOREIGN KEY (`hand_id`) REFERENCES `hands`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`tournament_id`) REFERENCES `tournaments`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `tournament_events_tournament_idx` ON `tournament_events` (`tournament_id`);--> statement-breakpoint
CREATE TABLE `tournament_participations` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`tournament_id` integer NOT NULL,
	`first_hand_at` integer,
	`last_hand_at` integer,
	`hand_count` integer NOT NULL,
	`table_count` integer NOT NULL,
	`entries` integer NOT NULL,
	`status` text NOT NULL,
	`place` integer,
	`prize` integer,
	`bounties` integer NOT NULL,
	`cost` integer,
	`net` integer,
	FOREIGN KEY (`tournament_id`) REFERENCES `tournaments`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tournament_participations_tournament_id_unique` ON `tournament_participations` (`tournament_id`);--> statement-breakpoint
CREATE TABLE `tournaments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`ps_tournament_id` text NOT NULL,
	`name` text,
	`buy_in` integer,
	`bounty` integer,
	`fee` integer,
	`currency` text,
	`is_freeroll` integer DEFAULT false NOT NULL,
	`entrants` integer,
	`prize_pool` integer,
	`summary_place` integer,
	`summary_prize` integer,
	`summary_raw` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tournaments_ps_tournament_id_unique` ON `tournaments` (`ps_tournament_id`);