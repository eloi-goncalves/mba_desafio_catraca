-- F06: momento do check-in (a coluna checked_in existe desde a F04).
ALTER TABLE tickets ADD COLUMN checked_in_at timestamptz;
