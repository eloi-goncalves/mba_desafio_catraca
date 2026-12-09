import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Pool } from '../../src/db.ts';
import { registrarRespostaDoGateway } from '../../src/compra/resposta-gateway.ts';
import { reservarIngresso, vagasDisponiveis } from '../../src/compra/reserva.ts';
import { iniciarGateway } from '../../src/gateway/worker.ts';
import { seed } from '../../src/seed.ts';
import { prepararBanco } from '../helpers/banco.ts';
import { ate, novoEvento, statusDo } from '../helpers/compra.ts';

// Escala 0.01 (GATEWAY_DELAY_SCALE do projeto de gates): 0001/0002 ≈ 20–35 ms; 0003 ≈ 300–370 ms.
let pool: Pool;
let worker: { parar(): Promise<void> };
const log = { info: () => undefined, error: () => undefined };
before(async () => {
  pool = await prepararBanco();
  await seed(pool);
  registrarRespostaDoGateway();
  registrarRespostaDoGateway(); // idempotente: registra uma vez só
  worker = iniciarGateway({ pool, log, escala: 0.01, intervaloMs: 10 });
});
after(async () => { await worker.parar(); await pool.end(); });

const comprador = { userId: null, email: 'gw@example.com' };
const processado = async (ticketId: string) => {
  const { rows } = await pool.query('SELECT processed_at FROM payment_requests WHERE ticket_id = $1', [ticketId]);
  return rows[0]?.processed_at != null;
};

test('compra: aprovado (0001) → confirmed', async () => {
  const e = await novoEvento(pool, { capacity: 1 });
  const t = await reservarIngresso(pool, e, comprador, '4000000000000001');
  assert.equal(await statusDo(pool, t.id), 'pending');
  await ate(() => processado(t.id));
  assert.equal(await statusDo(pool, t.id), 'confirmed');
  assert.equal(await vagasDisponiveis(pool, e), 0);
});

test('compra: recusado (0002) → declined e a vaga volta', async () => {
  const e = await novoEvento(pool, { capacity: 1 });
  const t = await reservarIngresso(pool, e, comprador, '4000000000000002');
  assert.equal(await vagasDisponiveis(pool, e), 0, 'pendente ocupa vaga');
  await ate(() => processado(t.id));
  assert.equal(await statusDo(pool, t.id), 'declined');
  assert.equal(await vagasDisponiveis(pool, e), 1);
  const t2 = await reservarIngresso(pool, e, comprador, '4000000000000001');
  await ate(() => processado(t2.id));
  assert.equal(await statusDo(pool, t2.id), 'confirmed');
});

test('compra: resposta do gateway só para pendente (cancelled e refunded não mudam)', async () => {
  const e = await novoEvento(pool, { capacity: 5 });
  const c = await reservarIngresso(pool, e, comprador, '4000000000000003');
  const r = await reservarIngresso(pool, e, comprador, '4000000000000003');
  await pool.query("UPDATE tickets SET status = 'cancelled' WHERE id = $1", [c.id]);
  await pool.query("UPDATE tickets SET status = 'refunded' WHERE id = $1", [r.id]);
  await ate(async () => (await processado(c.id)) && (await processado(r.id)));
  assert.ok(await processado(c.id) && await processado(r.id), 'respostas entregues');
  assert.equal(await statusDo(pool, c.id), 'cancelled');
  assert.equal(await statusDo(pool, r.id), 'refunded');
});
