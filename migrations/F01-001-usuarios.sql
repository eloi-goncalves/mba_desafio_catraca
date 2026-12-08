CREATE TABLE users (
  id            text PRIMARY KEY,
  name          text NOT NULL CHECK (length(trim(name)) > 0),
  email         text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role          text NOT NULL CHECK (role IN ('organizer', 'participant')),
  created_at    timestamptz NOT NULL DEFAULT now()
);
