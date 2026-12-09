import { vagasDisponiveis } from '../compra/reserva.ts';
import type { Executor } from '../db.ts';

export interface Painel {
  confirmados: number;
  pendentes: number;
  checkins: number;
  vagasDisponiveis: number;
  receitaCents: number;
  estornados: number;
}

/** Números do painel (R12): vitrine e API contam igual, pois ambas gravam em `tickets`. */
export async function painelDoEvento(db: Executor, eventId: string): Promise<Painel> {
  const { rows } = await db.query<{
    confirmados: number;
    pendentes: number;
    checkins: number;
    receita: string;
    estornados: number;
  }>(
    `SELECT count(*) FILTER (WHERE status = 'confirmed')::int AS confirmados,
            count(*) FILTER (WHERE status = 'pending')::int AS pendentes,
            count(*) FILTER (WHERE status = 'confirmed' AND checked_in)::int AS checkins,
            coalesce(sum(price_cents) FILTER (WHERE status = 'confirmed'), 0)::text AS receita,
            count(*) FILTER (WHERE status = 'refunded')::int AS estornados
       FROM tickets WHERE event_id = $1`,
    [eventId],
  );
  const r = rows[0];
  return {
    confirmados: r.confirmados,
    pendentes: r.pendentes,
    checkins: r.checkins,
    vagasDisponiveis: await vagasDisponiveis(db, eventId),
    receitaCents: Number(r.receita),
    estornados: r.estornados,
  };
}
