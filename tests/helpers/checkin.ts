import type { Pool } from '../../src/db.ts';
import { novoCodigo } from '../../src/compra/codigo.ts';
import { novoId } from '../../src/ids.ts';

/** Insere um ingresso direto no banco (sem passar pelo gateway) e devolve id e código. */
export async function novoIngresso(
  pool: Pool,
  eventId: string,
  status: 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded',
  checkedIn = false,
): Promise<{ id: string; code: string }> {
  const id = novoId('tkt');
  const code = novoCodigo();
  await pool.query(
    `INSERT INTO tickets (id, event_id, buyer_email, code, status, price_cents, checked_in)
     VALUES ($1, $2, 'checkin@example.com', $3, $4, 10000, $5)`,
    [id, eventId, code, status, checkedIn],
  );
  return { id, code };
}

export async function cancelarEventoNoBanco(pool: Pool, eventId: string): Promise<void> {
  await pool.query("UPDATE events SET status = 'cancelled' WHERE id = $1", [eventId]);
}
