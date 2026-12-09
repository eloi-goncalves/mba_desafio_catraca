import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Pool } from '../../src/db.ts';
import { cancelarEvento } from '../../src/cancelamento/cancelamento.ts';
import { registrarRespostaDoGateway } from '../../src/compra/resposta-gateway.ts';
import { reservarIngresso, vagasDisponiveis } from '../../src/compra/reserva.ts';
import { iniciarGateway } from '../../src/gateway/worker.ts';
import { seed } from '../../src/seed.ts';
import { prepararBanco } from '../helpers/banco.ts';
import { liberarResposta, respostaEntregue, segurarResposta } from '../helpers/cancelamento.ts';
import { ate, novoEvento, statusDo } from '../helpers/compra.ts';
import { EMAIL_A, idDoUsuario } from '../helpers/eventos.ts';

// XF-15 / CA-F08-03: a resposta de 0003 (aprova) e de 0004 (recusa) é adiada até depois do
// cancelamento e então entregue pelo worker real; o status não muda.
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

test('cancelamento: resposta tardia (0003 aprova, 0004 recusa) depois do cancelamento não muda o status', async () => {
  const e = await novoEvento(pool, { capacity: 5 });
  const conf = await reservarIngresso(pool, e, comprador, '4000000000000001');
  await ate(() => respostaEntregue(pool, conf.id), 10000);
  assert.equal(await statusDo(pool, conf.id), 'confirmed');
  const aprova = await reservarIngresso(pool, e, comprador, '4000000000000003');
  await segurarResposta(pool, aprova.id);
  const recusa = await reservarIngresso(pool, e, comprador, '4000000000000004');
  await segurarResposta(pool, recusa.id);
  assert.equal(await statusDo(pool, aprova.id), 'pending');
  assert.equal(await statusDo(pool, recusa.id), 'pending');

  assert.equal(await cancelarEvento(pool, e, a), 'cancelado');
  assert.equal(await statusDo(pool, conf.id), 'refunded');
  assert.equal(await statusDo(pool, aprova.id), 'cancelled');
  assert.equal(await statusDo(pool, recusa.id), 'cancelled');

  await liberarResposta(pool, aprova.id);
  await liberarResposta(pool, recusa.id);
  await ate(async () => (await respostaEntregue(pool, aprova.id)) && (await respostaEntregue(pool, recusa.id)), 10000);
  assert.ok(await respostaEntregue(pool, aprova.id), 'resposta tardia de 0003 entregue');
  assert.ok(await respostaEntregue(pool, recusa.id), 'resposta tardia de 0004 entregue');
  assert.equal(await statusDo(pool, aprova.id), 'cancelled');
  assert.equal(await statusDo(pool, recusa.id), 'cancelled');
  assert.equal(await statusDo(pool, conf.id), 'refunded');
  assert.equal(await vagasDisponiveis(pool, e), 0);
});
