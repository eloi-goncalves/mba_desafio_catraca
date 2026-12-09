import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { Pool } from '../../src/db.ts';
import { ocupadas } from '../../src/compra/reserva.ts';
import { seed } from '../../src/seed.ts';
import { appDeTeste } from '../helpers/app.ts';
import { prepararBanco } from '../helpers/banco.ts';
import { contarIngressos, novoEvento } from '../helpers/compra.ts';
import { apiComprar, corpoCompra, vagasNaApi } from '../helpers/parceiros.ts';

let pool: Pool;
let app: FastifyInstance;
before(async () => { pool = await prepararBanco(); await seed(pool); app = await appDeTeste(pool); });
after(async () => { await app.close(); await pool.end(); });

const RODADAS = 5;
const SIMULTANEAS = 30;
const LOTACAO = 5;

// CA-F05-06 / R07 pela API: 30 POSTs simultâneos num evento novo de lotação 5 → exatamente 5×202 e 25×409.
test(`parceiros: rajada de ${SIMULTANEAS} compras simultâneas em lotação ${LOTACAO}, ${RODADAS} rodadas → 5×202 + 25×409`, async () => {
  for (let r = 1; r <= RODADAS; r++) {
    const e = await novoEvento(pool, { capacity: LOTACAO });
    const respostas = await Promise.all(
      Array.from({ length: SIMULTANEAS }, (_, i) =>
        apiComprar(app, e, corpoCompra('4000000000000001', `carga${r}.${i}@example.com`))),
    );
    const contagem: Record<number, number> = {};
    for (const x of respostas) contagem[x.statusCode] = (contagem[x.statusCode] ?? 0) + 1;
    assert.deepEqual(contagem, { 202: LOTACAO, 409: SIMULTANEAS - LOTACAO }, `rodada ${r}`);
    for (const x of respostas.filter((y) => y.statusCode === 409)) assert.deepEqual(x.json(), { error: 'sold_out' });
    assert.equal(await contarIngressos(pool, e), LOTACAO, `rodada ${r}: ingressos no banco`);
    assert.equal(await ocupadas(pool, e), LOTACAO, `rodada ${r}: ocupadas`);
    assert.equal(await vagasNaApi(app, e), 0, `rodada ${r}: availableSeats`);
  }
});
