import { comTransacao, type Pool } from '../db.ts';

export type ResultadoCancelamento = 'cancelado' | 'nao_encontrado' | 'nao_publicado';

/**
 * Cancela o evento publicado do organizador (R11), de forma irreversível, numa transação que trava a
 * linha do evento (`FOR UPDATE`, a mesma trava da reserva e da edição): o evento vira `cancelled`,
 * confirmados viram `refunded` e pendentes viram `cancelled`. Compra concorrente espera a trava e, ao
 * continuar, encontra o evento cancelado. Respostas tardias do gateway só mudam ingresso `pending`
 * (F04), então não alteram nada depois daqui.
 */
export async function cancelarEvento(pool: Pool, eventId: string, organizerId: string): Promise<ResultadoCancelamento> {
  return comTransacao<ResultadoCancelamento>(pool, async (tx) => {
    const { rows } = await tx.query<{ status: string }>(
      'SELECT status FROM events WHERE id = $1 AND organizer_id = $2 FOR UPDATE',
      [eventId, organizerId],
    );
    if (!rows[0]) return 'nao_encontrado';
    if (rows[0].status !== 'published') return 'nao_publicado';
    await tx.query("UPDATE events SET status = 'cancelled', updated_at = now() WHERE id = $1", [eventId]);
    await tx.query(
      "UPDATE tickets SET status = 'refunded', updated_at = clock_timestamp() WHERE event_id = $1 AND status = 'confirmed'",
      [eventId],
    );
    await tx.query(
      "UPDATE tickets SET status = 'cancelled', updated_at = clock_timestamp() WHERE event_id = $1 AND status = 'pending'",
      [eventId],
    );
    return 'cancelado';
  });
}
