-- F04: ingressos. Um ingresso por compra; preço copiado do evento no momento da compra (R03).
-- Código de 8 caracteres sem Z e sem ambíguos (I, L, O, 0, 1), único (R09).
CREATE TABLE tickets (
  id          text PRIMARY KEY,
  event_id    text NOT NULL REFERENCES events(id),
  user_id     text REFERENCES users(id),
  buyer_email text NOT NULL,
  code        char(8) NOT NULL UNIQUE CHECK (code ~ '^[A-HJKMNP-Y2-9]{8}$'),
  status      text NOT NULL DEFAULT 'pending'
              CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled', 'refunded')),
  price_cents integer NOT NULL CHECK (price_cents > 0),
  checked_in  boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at  timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX tickets_event_status_idx ON tickets (event_id, status);
CREATE INDEX tickets_user_idx ON tickets (user_id);
