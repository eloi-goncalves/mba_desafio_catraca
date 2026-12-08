-- F03: solicitações ao gateway de pagamento simulado. Só o final do cartão é guardado.
-- ticket_id sem FK: a F03 entra antes da tabela de ingressos (F04) e a ferramenta de
-- diagnóstico cria solicitações avulsas.
CREATE TABLE payment_requests (
  id           bigserial PRIMARY KEY,
  ticket_id    text NOT NULL,
  last4        char(4) NOT NULL CHECK (last4 ~ '^[0-9]{4}$'),
  outcome      text NOT NULL CHECK (outcome IN ('approved', 'declined')),
  requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  respond_at   timestamptz NOT NULL,
  processed_at timestamptz
);
CREATE INDEX payment_requests_pendentes_idx ON payment_requests (respond_at) WHERE processed_at IS NULL;
