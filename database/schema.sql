-- Generated from the exact GitHub backend models during setup.

USE [Final_footy_DB];

GO

CREATE TABLE teams (
	team_id INTEGER NOT NULL IDENTITY, 
	team_name VARCHAR(100) NOT NULL, 
	primary_color VARCHAR(7) NULL, 
	short_code VARCHAR(3) NULL, 
	PRIMARY KEY (team_id), 
	UNIQUE (team_name)
);

GO

CREATE TABLE users (
	user_id INTEGER NOT NULL IDENTITY, 
	username VARCHAR(100) NOT NULL, 
	email VARCHAR(150) NOT NULL, 
	password_hash VARCHAR(255) NOT NULL, 
	PRIMARY KEY (user_id), 
	UNIQUE (username)
);

GO

CREATE TABLE favorite_sessions (
	token_hash VARCHAR(64) NOT NULL,
	user_id INTEGER NOT NULL,
	expires_at DATETIME NOT NULL,
	PRIMARY KEY (token_hash),
	FOREIGN KEY(user_id) REFERENCES users (user_id)
);

GO

CREATE TABLE favorites (
	user_id INTEGER NOT NULL,
	card_id VARCHAR(50) NOT NULL,
	PRIMARY KEY (user_id, card_id),
	FOREIGN KEY(user_id) REFERENCES users (user_id)
);

GO

CREATE TABLE matches (
	match_id INTEGER NOT NULL IDENTITY, 
	match_date DATETIME NOT NULL, 
	location VARCHAR(200) NULL, 
	user_id INTEGER NULL, 
	job_id VARCHAR(36) NULL, 
	source_video VARCHAR(500) NULL, 
	status VARCHAR(30) NOT NULL, 
	PRIMARY KEY (match_id), 
	FOREIGN KEY(user_id) REFERENCES users (user_id), 
	UNIQUE (job_id)
);

GO

CREATE TABLE match_possession (
    match_id INTEGER NOT NULL PRIMARY KEY REFERENCES matches(match_id) ON DELETE CASCADE,
    stats_json NVARCHAR(MAX) NOT NULL
);

CREATE TABLE match_summaries (
	summary_id INTEGER NOT NULL IDENTITY PRIMARY KEY,
	match_id INTEGER NULL REFERENCES matches (match_id) ON DELETE CASCADE,
	batch_id VARCHAR(36) NULL,
	team NVARCHAR(100) NULL,
	summary_text NVARCHAR(MAX) NOT NULL,
	CHECK ((match_id IS NULL AND batch_id IS NOT NULL) OR
	       (match_id IS NOT NULL AND batch_id IS NULL)),
	CONSTRAINT uq_match_summary_team UNIQUE (match_id, batch_id, team)
);

GO

CREATE TABLE performance_summaries (
	summary_id VARCHAR(64) NOT NULL PRIMARY KEY,
	performance_type VARCHAR(10) NOT NULL,
	view_type VARCHAR(12) NOT NULL,
	selected_entities NVARCHAR(MAX) NOT NULL,
	match_ids NVARCHAR(MAX) NOT NULL,
	graph_data NVARCHAR(MAX) NOT NULL,
	summary_text NVARCHAR(MAX) NOT NULL,
	created_at DATETIME NOT NULL,
	updated_at DATETIME NOT NULL
);

GO

CREATE TABLE players (
	player_id INTEGER NOT NULL IDENTITY, 
	name NVARCHAR(100) NULL, 
	jersey_no INTEGER NULL, 
	team_id INTEGER NULL, 
	position VARCHAR(2) NULL, 
	PRIMARY KEY (player_id), 
	CONSTRAINT uq_player_team_jersey UNIQUE (team_id, jersey_no), 
	FOREIGN KEY(team_id) REFERENCES teams (team_id)
);

GO

CREATE TABLE team_aliases (
	alias_id INTEGER NOT NULL IDENTITY, 
	alias VARCHAR(100) NOT NULL, 
	team_id INTEGER NOT NULL, 
	PRIMARY KEY (alias_id), 
	FOREIGN KEY(team_id) REFERENCES teams (team_id)
);

GO

CREATE TABLE user_logs (
	log_id INTEGER NOT NULL IDENTITY, 
	user_id INTEGER NOT NULL, 
	action VARCHAR(50) NOT NULL, 
	timestamp DATETIME NOT NULL, 
	ip_address VARCHAR(50) NULL, 
	PRIMARY KEY (log_id), 
	FOREIGN KEY(user_id) REFERENCES users (user_id)
);

GO

CREATE TABLE events (
	event_id INTEGER NOT NULL IDENTITY, 
	match_id INTEGER NOT NULL, 
	event_type VARCHAR(50) NOT NULL, 
	description VARCHAR(500) NULL, 
	video_path VARCHAR(500) NULL, 
	time_seconds FLOAT NULL, 
	clip_start_seconds FLOAT NULL, 
	clip_end_seconds FLOAT NULL, 
	PRIMARY KEY (event_id), 
	FOREIGN KEY(match_id) REFERENCES matches (match_id)
);

GO

CREATE TABLE plays (
	play_id INTEGER NOT NULL IDENTITY, 
	team_id INTEGER NULL, 
	match_id INTEGER NOT NULL, 
	score INTEGER NOT NULL, 
	PRIMARY KEY (play_id), 
	FOREIGN KEY(team_id) REFERENCES teams (team_id), 
	FOREIGN KEY(match_id) REFERENCES matches (match_id)
);

GO

CREATE TABLE occurrences (
	occurrence_id INTEGER NOT NULL IDENTITY, 
	event_id INTEGER NOT NULL, 
	play_id INTEGER NULL, 
	player_id INTEGER NULL, 
	start_time FLOAT NULL, 
	end_time FLOAT NULL, 
	detected_track_id INTEGER NULL, 
	detected_jersey_no INTEGER NULL, 
	detected_player_name NVARCHAR(100) NULL, 
	detected_team_name VARCHAR(100) NULL, 
	team_confidence FLOAT NULL, 
	jersey_confidence FLOAT NULL, 
	name_confidence FLOAT NULL, 
	role VARCHAR(20) NULL, 
	PRIMARY KEY (occurrence_id), 
	FOREIGN KEY(event_id) REFERENCES events (event_id), 
	FOREIGN KEY(play_id) REFERENCES plays (play_id), 
	FOREIGN KEY(player_id) REFERENCES players (player_id)
);

GO

CREATE INDEX ix_teams_short_code ON teams (short_code);

GO

CREATE UNIQUE INDEX ix_users_email ON users (email);

GO

CREATE UNIQUE INDEX ix_team_aliases_alias ON team_aliases (alias);

GO
