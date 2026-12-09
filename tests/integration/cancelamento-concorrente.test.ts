import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { Pool } from '../../src/db.ts';
import { cancelarEvento } from '../../src/cancelamento/cancelamento.ts';
import { iniciarGateway } from '../../src/gateway/worker.ts';
import { seed } from '../../src/seed.ts';
import { appDeTeste } from '../helpers/app.ts';
import { prepararBanco } from '../helpers/banco.ts';
import { esperar, novoEvento } from '../helpers/compra.ts';
import { EMAIL_A, idDoUsuario } from '../helpers/eventos.ts';
import { apiComprar, corpoCompra } from '../helpers/parceiros.ts';

// CA-F08-06: compras pela API concorrentes com o cancelamento. A trava única por evento garante que
// nenhuma sobra pendente ou confirmada. Escala 0.01: as respostas do gateway chegam durante o teste.
let pool: Pool;
let app: FastifyInstance;
let worker: { parar(): Promise<void> };
let a: string;
before(async () => {
  pool = await prepararBanco();
  await seed(pool);
  app = await appDeTeste(pool);
  worker = iniciarGateway({ pool, log: { info: () => undefined, error: () => undefined }, escala: 0.01, intervaloMs: 10 });
  a = await idDoUsuario(pool, EMAIL_A);
});
after(async () => { await worker.parar(); await app.close(); await pool.end(); });

const RODADAS = 5;
const SIMULTANEAS = 30;

test(`cancelamento: concorrência — ${SIMULTANEAS} compras pela API com o cancelamento, ${RODADAS} rodadas, nada pendente/confirmado`, async () => {
  for (let r = 1; r <= RODADAS; r++) {
    const e = await novoEvento(pool, { capacity: 5 });
    const compras = Array.from({ length: SIMULTANEAS }, (_, i) =>
      apiComprar(app, e, corpoCompra('4000000000000001', `corrida${r}.${i}@example.com`)));
    // Cancela no meio da rajada (o momento varia entre as rodadas).
    await esperar((r - 1) * 2);
    const resultado = await cancelarEvento(pool, e, a);
    const respostas = await Promise.all(compras);
    assert.equal(resultado, 'cancelado', `rodada ${r}`);
    for (const res of respostas) assert.ok([202, 404, 409].includes(res.statusCode), `rodada ${r}: ${res.statusCode}`);
    await esperar(150); // respostas do gateway (≈ 20–35 ms) chegam depois do cancelamento
    const { rows } = await pool.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM tickets WHERE event_id = $1 AND status IN ('pending', 'confirmed')", [e]);
    assert.equal(rows[0].n, 0, `rodada ${r}: pendentes/confirmados`);
    const depois = await apiComprar(app, e, corpoCompra());
    assert.equal(depois.statusCode, 404);
    assert.deepEqual(depois.json(), { error: 'event_not_available' });
  }
});
