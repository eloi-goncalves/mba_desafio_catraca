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
    // Trava compartilhada na linha do evento antes da do ingresso: mesma ordem (evento → ingresso) do
    // cancelamento e do check-in. Sem ela, o lote do worker (vários ingressos numa transação) e o
    // UPDATE em massa do cancelamento travavam ingressos em ordens diferentes e entravam em deadlock.
    await tx.query('SELECT 1 FROM events e JOIN tickets t ON t.event_id = e.id WHERE t.id = $1 FOR SHARE OF e', [ticketId]);
    await tx.query(
      "UPDATE tickets SET status = $2, updated_at = clock_timestamp() WHERE id = $1 AND status = 'pending'",
      [ticketId, NOVO_STATUS[resultado]],
    );
  });
}
