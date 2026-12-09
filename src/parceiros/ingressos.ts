import { COLUNAS_INGRESSO, paraIngresso, type LinhaIngresso } from '../compra/reserva.ts';
import type { Ingresso } from '../compra/tipos.ts';
import type { Executor } from '../db.ts';

/** Ingresso de qualquer canal (vitrine ou API) pelo id; inexistente → null. */
export async function ingressoPorId(db: Executor, ticketId: string): Promise<Ingresso | null> {
  const { rows } = await db.query<LinhaIngresso>(`SELECT ${COLUNAS_INGRESSO} FROM tickets WHERE id = $1`, [ticketId]);
  return rows[0] ? paraIngresso(rows[0]) : null;
}

/** Consulta no formato do contrato, nesta ordem de chaves. */
export function serializarIngresso(t: Ingresso): {
  ticketId: string;
  code: string;
  eventId: string;
  status: string;
  checkedIn: boolean;
} {
  return { ticketId: t.id, code: t.code, eventId: t.eventId, status: t.status, checkedIn: t.checkedIn };
}
