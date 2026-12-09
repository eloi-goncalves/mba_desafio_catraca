import { aoResponder } from '../gateway/gateway.ts';
import type { Resultado } from '../gateway/regras.ts';

const NOVO_STATUS: Record<Resultado, 'confirmed' | 'declined'> = { approved: 'confirmed', declined: 'declined' };

let registrado = false;

/**
 * Registra (uma vez por processo) a aplicação da resposta do gateway (R08), na transação do worker.
 * Só ingresso `pending` muda: resposta tardia não altera `cancelled`/`refunded` (R11).
 */
export function registrarRespostaDoGateway(): void {
  if (registrado) return;
  registrado = true;
  aoResponder(async (ticketId, resultado, tx) => {
    await tx.query(
      "UPDATE tickets SET status = $2, updated_at = clock_timestamp() WHERE id = $1 AND status = 'pending'",
      [ticketId, NOVO_STATUS[resultado]],
    );
  });
}
