import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Pool } from '../../src/db.ts';
import { cancelarEvento } from '../../src/cancelamento/cancelamento.ts';
import { registrarRespostaDoGateway } from '../../src/compra/resposta-gateway.ts';
import { reservarIngresso, vagasDisponiveis } from '../../src/compra/reserva.ts';
import { iniciarGateway } from '../../src/gateway/worker.ts';
import { seed } from '../../src/seed.ts';
import { prepararBanco } from '../helpers/banco.ts';
import { ate, novoEvento, statusDo } from '../helpers/compra.ts';
import { EMAIL_A, idDoUsuario } from '../helpers/eventos.ts';

// XF-15 / CA-F08-03 com escala 0.01: 0001/0002 ≈ 20–35 ms; 0003/0004 ≈ 300–370 ms (respostas tardias).
let pool: Pool;
let worker: { parar(): Promise<void> };
let a: string;
before(async () => {
  pool = await prepararBanco();
  await seed(pool);
  registrarRespostaDoGateway();
  worker = iniciarGateway({ pool, log: { info: () => undefined, error: () => undefined }, escala: 0.01, intervaloMs: 10 });
  a = await idDoUsuario(pool, EMAIL_A);
});
after(async () => { await worker.parar(); await pool.end(); });

const comprador = { userId: null, email: 'tardia@example.com' };
const processado = async (ticketId: string) =>
  (await pool.query('SELECT processed_at FROM payment_requests WHERE ticket_id = $1', [ticketId])).rows[0]
    ?.processed_at != null;

test('cancelamento: resposta tardia (0003 aprova, 0004 recusa) depois do cancelamento não muda o status', async () => {
  const e = await novoEvento(pool, { capacity: 5 });
  const conf = await reservarIngresso(pool, e, comprador, '4000000000000001');
  await ate(() => processado(conf.id));
  assert.equal(await statusDo(pool, conf.id), 'confirmed');
  const aprova = await reservarIngresso(pool, e, comprador, '4000000000000003');
  const recusa = await reservarIngresso(pool, e, comprador, '4000000000000004');
  assert.equal(await statusDo(pool, aprova.id), 'pending');
  assert.equal(await statusDo(pool, recusa.id), 'pending');

  assert.equal(await cancelarEvento(pool, e, a), 'cancelado');
  // O cancelamento veio antes das respostas lentas.
  assert.ok(!(await processado(aprova.id)) && !(await processado(recusa.id)), 'cancelado antes da resposta');
  assert.equal(await statusDo(pool, conf.id), 'refunded');
  assert.equal(await statusDo(pool, aprova.id), 'cancelled');
  assert.equal(await statusDo(pool, recusa.id), 'cancelled');

  await ate(async () => (await processado(aprova.id)) && (await processado(recusa.id)));
  assert.ok(await processado(aprova.id), 'resposta tardia de 0003 entregue');
  assert.ok(await processado(recusa.id), 'resposta tardia de 0004 entregue');
  assert.equal(await statusDo(pool, aprova.id), 'cancelled');
  assert.equal(await statusDo(pool, recusa.id), 'cancelled');
  assert.equal(await statusDo(pool, conf.id), 'refunded');
  assert.equal(await vagasDisponiveis(pool, e), 0);
});
