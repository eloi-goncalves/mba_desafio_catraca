import { comTransacao, type Pool } from '../db.ts';

export type ResultadoCheckin =
  | 'Ingresso inválido para este evento'
  | 'Evento cancelado'
  | 'Ingresso não confirmado'
  | 'Ingresso já utilizado'
  | 'Entrada liberada';

/**
 * Check-in (R10): a primeira situação verdadeira vale. Trava a linha do evento (mesma trava da
 * compra e do cancelamento) e a do ingresso; a marcação só acontece se ainda não houve check-in.
 */
export async function fazerCheckin(pool: Pool, eventId: string, codigo: string): Promise<ResultadoCheckin> {
  const code = codigo.trim().toUpperCase();
  return comTransacao(pool, async (tx) => {
    const ev = await tx.query<{ status: string }>('SELECT status FROM events WHERE id = $1 FOR UPDATE', [eventId]);
    const t = await tx.query<{ id: string; status: string; checked_in: boolean }>(
      'SELECT id, status, checked_in FROM tickets WHERE event_id = $1 AND code = $2 FOR UPDATE',
      [eventId, code],
    );
    const ingresso = t.rows[0];
    if (!ev.rows[0] || !ingresso) return 'Ingresso inválido para este evento';
    if (ev.rows[0].status === 'cancelled') return 'Evento cancelado';
    if (ingresso.status !== 'confirmed') return 'Ingresso não confirmado';
    if (ingresso.checked_in) return 'Ingresso já utilizado';
    const r = await tx.query(
      'UPDATE tickets SET checked_in = true, checked_in_at = now() WHERE id = $1 AND checked_in = false',
      [ingresso.id],
    );
    return r.rowCount === 1 ? 'Entrada liberada' : 'Ingresso já utilizado';
  });
}
