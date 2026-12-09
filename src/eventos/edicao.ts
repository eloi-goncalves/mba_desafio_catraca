import { comTransacao, type Pool, type PoolClient } from '../db.ts';
import { COLUNAS_EVENTO, paraEvento } from './repo.ts';
import type { DadosEvento, Evento } from './tipos.ts';

/** Validação extra da edição, executada com a linha do evento travada; devolve a mensagem de erro ou null. */
export type ValidacaoDeEdicao = (tx: PoolClient, atual: Evento, novos: DadosEvento) => Promise<string | null>;

export type ResultadoEdicao = { ok: true } | { ok: false; status: 404 | 409 | 422; erros: string[] };

/** Mensagem de edição ou publicação recusada por evento cancelado (R11). */
export const EVENTO_CANCELADO = 'Evento cancelado não pode ser alterado';

const validacoes: ValidacaoDeEdicao[] = [];

/** Ponto de extensão: a F04 registra aqui a checagem de lotação × vagas ocupadas (R03). */
export function registrarValidacaoDeEdicao(v: ValidacaoDeEdicao): void {
  validacoes.push(v);
}

/** Só para testes: remove uma validação registrada. */
export function removerValidacaoDeEdicao(v: ValidacaoDeEdicao): void {
  const i = validacoes.indexOf(v);
  if (i >= 0) validacoes.splice(i, 1);
}

/**
 * Edita o evento do organizador numa transação que trava a linha (`FOR UPDATE`) e roda as
 * validações registradas antes do UPDATE. Os dados já chegam validados por R01.
 */
export async function editarEvento(
  pool: Pool,
  eventId: string,
  organizerId: string,
  dados: DadosEvento,
): Promise<ResultadoEdicao> {
  return comTransacao<ResultadoEdicao>(pool, async (tx) => {
    const { rows } = await tx.query(
      `SELECT ${COLUNAS_EVENTO} FROM events WHERE id = $1 AND organizer_id = $2 FOR UPDATE`,
      [eventId, organizerId],
    );
    if (rows.length === 0) return { ok: false, status: 404, erros: [] };
    const atual = paraEvento(rows[0]);
    // R11: cancelado é irreversível; checado com a trava, vale mesmo em corrida com o cancelamento.
    if (atual.status === 'cancelled') return { ok: false, status: 409, erros: [EVENTO_CANCELADO] };
    const erros: string[] = [];
    for (const v of validacoes) {
      const erro = await v(tx, atual, dados);
      if (erro) erros.push(erro);
    }
    if (erros.length > 0) return { ok: false, status: 422, erros };
    await tx.query(
      `UPDATE events SET name = $3, starts_at = $4, venue = $5, capacity = $6, price_cents = $7, updated_at = now()
       WHERE id = $1 AND organizer_id = $2`,
      [eventId, organizerId, dados.name, dados.startsAt, dados.venue, dados.capacity, dados.priceCents],
    );
    return { ok: true };
  });
}
