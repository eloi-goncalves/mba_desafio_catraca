import { comTransacao, type Executor, type Pool, type PoolClient } from '../db.ts';
import { solicitarPagamento, validarCartao } from '../gateway/gateway.ts';
import { novoId } from '../ids.ts';
import { novoCodigo } from './codigo.ts';
import { ErroCompra, type Ingresso, type StatusIngresso } from './tipos.ts';

export const COLUNAS_INGRESSO = 'id, event_id, user_id, buyer_email, code, status, price_cents, checked_in, created_at';

export interface LinhaIngresso {
  id: string;
  event_id: string;
  user_id: string | null;
  buyer_email: string;
  code: string;
  status: StatusIngresso;
  price_cents: number;
  checked_in: boolean;
  created_at: Date;
}

export function paraIngresso(r: LinhaIngresso): Ingresso {
  return {
    id: r.id,
    eventId: r.event_id,
    userId: r.user_id,
    buyerEmail: r.buyer_email,
    code: r.code,
    status: r.status,
    priceCents: r.price_cents,
    checkedIn: r.checked_in,
    createdAt: r.created_at,
  };
}

/** Vagas ocupadas (R05): pendentes + confirmados. */
export async function ocupadas(db: Executor, eventId: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM tickets WHERE event_id = $1 AND status IN ('pending', 'confirmed')",
    [eventId],
  );
  return rows[0].n;
}

/** Vagas disponíveis (R05): 0 se cancelado ou inexistente; senão max(0, lotação − ocupadas). */
export async function vagasDisponiveis(db: Executor, eventId: string): Promise<number> {
  const { rows } = await db.query<{ capacity: number; status: string }>(
    'SELECT capacity, status FROM events WHERE id = $1',
    [eventId],
  );
  if (!rows[0] || rows[0].status === 'cancelled') return 0;
  return Math.max(0, rows[0].capacity - (await ocupadas(db, eventId)));
}

const TENTATIVAS_CODIGO = 5;

async function inserirIngresso(
  tx: PoolClient,
  eventId: string,
  comprador: { userId: string | null; email: string },
  priceCents: number,
): Promise<Ingresso> {
  for (let i = 1; ; i++) {
    await tx.query('SAVEPOINT codigo');
    try {
      const { rows } = await tx.query<LinhaIngresso>(
        `INSERT INTO tickets (id, event_id, user_id, buyer_email, code, price_cents)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${COLUNAS_INGRESSO}`,
        [novoId('tkt'), eventId, comprador.userId, comprador.email, novoCodigo(), priceCents],
      );
      await tx.query('RELEASE SAVEPOINT codigo');
      return paraIngresso(rows[0]);
    } catch (erro) {
      await tx.query('ROLLBACK TO SAVEPOINT codigo');
      const e = erro as { code?: string; constraint?: string };
      // Colisão de código (ou de id): sorteia de novo, até TENTATIVAS_CODIGO vezes.
      if (e.code !== '23505' || i >= TENTATIVAS_CODIGO) throw erro;
    }
  }
}

/**
 * Reserva uma vaga (R05–R07). Ordem: cartão (antes de tocar o banco) → evento publicado → vaga.
 * Numa transação curta: trava a linha do evento (`FOR UPDATE`), conta pendentes + confirmados com a
 * trava, insere o ingresso `pending` com o preço vigente e grava a solicitação ao gateway; `COMMIT`.
 * Compras do mesmo evento ficam serializadas pela trava; não espera a resposta do gateway.
 */
export async function reservarIngresso(
  pool: Pool,
  eventId: string,
  comprador: { userId: string | null; email: string },
  cartao: string,
): Promise<Ingresso> {
  if (!validarCartao(cartao)) throw new ErroCompra('cartao_invalido');
  return comTransacao(pool, async (tx) => {
    const { rows } = await tx.query<{ status: string; capacity: number; price_cents: number }>(
      'SELECT status, capacity, price_cents FROM events WHERE id = $1 FOR UPDATE',
      [eventId],
    );
    const evento = rows[0];
    if (!evento || evento.status !== 'published') throw new ErroCompra('evento_indisponivel');
    if ((await ocupadas(tx, eventId)) >= evento.capacity) throw new ErroCompra('esgotado');
    const ingresso = await inserirIngresso(tx, eventId, comprador, evento.price_cents);
    await solicitarPagamento(ingresso.id, cartao, tx);
    return ingresso;
  });
}

/** Ingressos do participante, do mais antigo ao mais novo, com o nome do evento. */
export async function ingressosDoUsuario(
  db: Executor,
  userId: string,
): Promise<Array<Ingresso & { eventName: string }>> {
  const { rows } = await db.query<LinhaIngresso & { event_name: string }>(
    `SELECT ${COLUNAS_INGRESSO.split(', ').map((c) => `t.${c}`).join(', ')}, e.name AS event_name
     FROM tickets t JOIN events e ON e.id = t.event_id
     WHERE t.user_id = $1 ORDER BY t.created_at, t.id`,
    [userId],
  );
  return rows.map((r) => ({ ...paraIngresso(r), eventName: r.event_name }));
}
