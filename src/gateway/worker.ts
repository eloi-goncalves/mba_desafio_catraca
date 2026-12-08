import type { Pool } from '../db.ts';
import { callbacksRegistrados } from './gateway.ts';
import type { Resultado } from './regras.ts';
import { escalaDoAmbiente } from './regras.ts';
import { lerConfig } from '../config.ts';

export interface Log {
  info(msg: string): void;
  error(obj: unknown, msg?: string): void;
}

const LOTE = 50;

/**
 * Um ciclo do worker: numa transação, trava as solicitações vencidas e não processadas
 * (`FOR UPDATE SKIP LOCKED`), chama os callbacks e marca `processed_at`. Cada linha fica num
 * savepoint: callback com erro desfaz só aquela linha, que volta no próximo ciclo.
 * Devolve quantas respostas foram entregues.
 */
export async function processarVencidas(pool: Pool, log?: Log): Promise<number> {
  const tx = await pool.connect();
  const entregues: Array<{ ticketId: string; resultado: Resultado; atrasoMs: number }> = [];
  try {
    await tx.query('BEGIN');
    const { rows } = await tx.query<{ id: string; ticket_id: string; outcome: Resultado }>(
      `SELECT id, ticket_id, outcome FROM payment_requests
       WHERE processed_at IS NULL AND respond_at <= clock_timestamp()
       ORDER BY respond_at LIMIT ${LOTE}
       FOR UPDATE SKIP LOCKED`,
    );
    for (const r of rows) {
      await tx.query('SAVEPOINT entrega');
      try {
        for (const fn of callbacksRegistrados()) await fn(r.ticket_id, r.outcome, tx);
        const { rows: [m] } = await tx.query<{ atraso_ms: number }>(
          `UPDATE payment_requests SET processed_at = clock_timestamp() WHERE id = $1
           RETURNING round(extract(epoch FROM processed_at - requested_at) * 1000)::int AS atraso_ms`,
          [r.id],
        );
        await tx.query('RELEASE SAVEPOINT entrega');
        entregues.push({ ticketId: r.ticket_id, resultado: r.outcome, atrasoMs: m.atraso_ms });
      } catch (erro) {
        await tx.query('ROLLBACK TO SAVEPOINT entrega');
        log?.error({ err: erro }, `gateway callback falhou ticket=${r.ticket_id}; nova tentativa no próximo ciclo`);
      }
    }
    await tx.query('COMMIT');
  } catch (erro) {
    await tx.query('ROLLBACK').catch(() => undefined);
    throw erro;
  } finally {
    tx.release();
  }
  for (const e of entregues) {
    log?.info(`gateway resposta entregue ticket=${e.ticketId} resultado=${e.resultado} atrasoMs=${e.atrasoMs}`);
  }
  return entregues.length;
}

/** Inicia o worker do gateway simulado no processo atual (um ciclo por vez, sem sobreposição). */
export function iniciarGateway(o: { pool: Pool; log: Log; escala?: number; intervaloMs?: number }): { parar(): Promise<void> } {
  const escala = o.escala ?? escalaDoAmbiente();
  const intervaloMs = o.intervaloMs ?? lerConfig().gatewayPollMs;
  let ciclo: Promise<void> | null = null;
  const timer = setInterval(() => {
    if (ciclo) return;
    ciclo = processarVencidas(o.pool, o.log)
      .then(() => undefined)
      .catch((erro: unknown) => o.log.error({ err: erro }, 'gateway: falha no ciclo do worker'))
      .finally(() => { ciclo = null; });
  }, intervaloMs);
  o.log.info(`gateway simulado iniciado modo=${escala === 1 ? 'padrao' : 'acelerado'} escala=${escala} intervaloMs=${intervaloMs}`);
  return {
    async parar() {
      clearInterval(timer);
      if (ciclo) await ciclo;
    },
  };
}
