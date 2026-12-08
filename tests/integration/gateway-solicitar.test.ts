import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { comTransacao, type Pool } from '../../src/db.ts';
import { CartaoInvalido, solicitarPagamento } from '../../src/gateway/gateway.ts';
import { prepararBanco, unico } from '../helpers/banco.ts';

let pool: Pool;
before(async () => { pool = await prepararBanco(); });
after(async () => { await pool.end(); });

async function linhas(ticketId: string) {
  const { rows } = await pool.query<{ last4: string; outcome: string; atraso_ms: number; processed_at: Date | null }>(
    `SELECT last4, outcome, extract(epoch FROM respond_at - requested_at) * 1000 AS atraso_ms, processed_at
     FROM payment_requests WHERE ticket_id = $1`, [ticketId]);
  return rows;
}

test('gateway: solicitarPagamento grava só o final do cartão e retorna sem esperar o atraso', async () => {
  const ticketId = `tkt_${unico()}`;
  const ini = performance.now();
  await comTransacao(pool, (tx) => solicitarPagamento(ticketId, '4000000000000003', tx, 1));
  const levou = performance.now() - ini;
  assert.ok(levou < 200, `levou ${levou} ms`);
  const rows = await linhas(ticketId);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].last4, '0003');
  assert.equal(rows[0].outcome, 'approved');
  assert.equal(rows[0].processed_at, null);
  assert.ok(Number(rows[0].atraso_ms) >= 30000 && Number(rows[0].atraso_ms) <= 37000, `atraso ${rows[0].atraso_ms}`);
  const { rows: cols } = await pool.query<{ c: string }>(
    "SELECT string_agg(column_name, ',' ORDER BY ordinal_position) AS c FROM information_schema.columns WHERE table_name = 'payment_requests'");
  assert.equal(cols[0].c, 'id,ticket_id,last4,outcome,requested_at,respond_at,processed_at');
});

test('gateway: cartão inválido lança CartaoInvalido e não grava nada', async () => {
  for (const cartao of ['123', '400000000000001', '40000000000000011', '400000000000000a']) {
    const ticketId = `tkt_${unico()}`;
    await assert.rejects(comTransacao(pool, (tx) => solicitarPagamento(ticketId, cartao, tx)),
      (e: unknown) => e instanceof CartaoInvalido && e.codigo === 'cartao_invalido');
    assert.equal((await linhas(ticketId)).length, 0);
  }
});

test('gateway: ROLLBACK de quem chama não deixa solicitação', async () => {
  const ticketId = `tkt_${unico()}`;
  await assert.rejects(comTransacao(pool, async (tx) => {
    await solicitarPagamento(ticketId, '4000000000000001', tx);
    throw new Error('compra desfeita');
  }), /compra desfeita/);
  assert.equal((await linhas(ticketId)).length, 0);
});
