import type { Pool } from '../../src/db.ts';
import { criarEvento, publicarEvento } from '../../src/eventos/repo.ts';
import { converterInicio } from '../../src/eventos/validacao.ts';
import { unico } from './banco.ts';
import { EMAIL_A, idDoUsuario } from './eventos.ts';

/** Cria um evento do organizador A da seed (publicado, salvo `rascunho: true`) e devolve o id. */
export async function novoEvento(
  pool: Pool,
  o: { capacity?: number; priceCents?: number; rascunho?: boolean; nome?: string } = {},
): Promise<string> {
  const a = await idDoUsuario(pool, EMAIL_A);
  const e = await criarEvento(pool, a, {
    name: o.nome ?? `Show ${unico()}`,
    startsAt: converterInicio('2030-03-15T20:00')!,
    venue: 'Bar da Compra',
    capacity: o.capacity ?? 2,
    priceCents: o.priceCents ?? 10000,
  });
  if (!o.rascunho) await publicarEvento(pool, e.id, a);
  return e.id;
}

export async function contarIngressos(pool: Pool, eventId: string): Promise<number> {
  const { rows } = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM tickets WHERE event_id = $1', [eventId]);
  return rows[0].n;
}

export async function statusDo(pool: Pool, ticketId: string): Promise<string> {
  const { rows } = await pool.query<{ status: string }>('SELECT status FROM tickets WHERE id = $1', [ticketId]);
  return rows[0].status;
}

export const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Espera até a condição valer ou o tempo acabar. */
export async function ate(cond: () => Promise<boolean>, ms = 5000): Promise<void> {
  const limite = Date.now() + ms;
  while (!(await cond()) && Date.now() < limite) await esperar(20);
}
