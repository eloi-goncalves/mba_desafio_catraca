import type { Executor } from '../db.ts';
import { novoId } from '../ids.ts';
import type { DadosEvento, Evento, StatusEvento } from './tipos.ts';

// Na área de organizador, todo acesso a um evento filtra por organizer_id (R13): nunca buscar só por id.

export const COLUNAS_EVENTO =
  'id, organizer_id, name, starts_at, venue, capacity, price_cents, status, created_at';

interface LinhaEvento {
  id: string;
  organizer_id: string;
  name: string;
  starts_at: Date;
  venue: string;
  capacity: number;
  price_cents: number;
  status: StatusEvento;
  created_at: Date;
}

export function paraEvento(r: LinhaEvento): Evento {
  return {
    id: r.id,
    organizerId: r.organizer_id,
    name: r.name,
    startsAt: r.starts_at,
    venue: r.venue,
    capacity: r.capacity,
    priceCents: r.price_cents,
    status: r.status,
    createdAt: r.created_at,
  };
}

async function buscar(db: Executor, sql: string, params: unknown[]): Promise<Evento[]> {
  const { rows } = await db.query<LinhaEvento>(sql, params);
  return rows.map(paraEvento);
}

/** Cria o evento sempre como rascunho (R02). */
export async function criarEvento(db: Executor, organizerId: string, dados: DadosEvento): Promise<Evento> {
  const [e] = await buscar(
    db,
    `INSERT INTO events (id, organizer_id, name, starts_at, venue, capacity, price_cents)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING ${COLUNAS_EVENTO}`,
    [novoId('evt'), organizerId, dados.name, dados.startsAt, dados.venue, dados.capacity, dados.priceCents],
  );
  return e;
}

/** Evento do organizador; de outro organizador ou inexistente → null (R13). */
export async function eventoDoOrganizador(db: Executor, eventId: string, organizerId: string): Promise<Evento | null> {
  const [e] = await buscar(db, `SELECT ${COLUNAS_EVENTO} FROM events WHERE id = $1 AND organizer_id = $2`, [
    eventId,
    organizerId,
  ]);
  return e ?? null;
}

export async function eventosDoOrganizador(db: Executor, organizerId: string): Promise<Evento[]> {
  return buscar(db, `SELECT ${COLUNAS_EVENTO} FROM events WHERE organizer_id = $1 ORDER BY starts_at, id`, [
    organizerId,
  ]);
}

/** Publicado (e portanto não cancelado); rascunho, cancelado ou inexistente → null. */
export async function eventoPublicado(db: Executor, eventId: string): Promise<Evento | null> {
  const [e] = await buscar(db, `SELECT ${COLUNAS_EVENTO} FROM events WHERE id = $1 AND status = 'published'`, [eventId]);
  return e ?? null;
}

export async function eventosPublicados(db: Executor): Promise<Evento[]> {
  return buscar(db, `SELECT ${COLUNAS_EVENTO} FROM events WHERE status = 'published' ORDER BY starts_at, id`, []);
}

/** Só rascunho do próprio organizador vira publicado. */
export async function publicarEvento(
  db: Executor,
  eventId: string,
  organizerId: string,
): Promise<'ok' | 'nao_encontrado' | 'conflito'> {
  const { rowCount } = await db.query(
    `UPDATE events SET status = 'published', updated_at = now()
     WHERE id = $1 AND organizer_id = $2 AND status = 'draft'`,
    [eventId, organizerId],
  );
  if (rowCount && rowCount > 0) return 'ok';
  return (await eventoDoOrganizador(db, eventId, organizerId)) ? 'conflito' : 'nao_encontrado';
}
