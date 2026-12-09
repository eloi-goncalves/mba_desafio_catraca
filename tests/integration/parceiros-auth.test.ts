import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { Pool } from '../../src/db.ts';
import { seed } from '../../src/seed.ts';
import { appDeTeste } from '../helpers/app.ts';
import { prepararBanco } from '../helpers/banco.ts';
import { contarIngressos, novoEvento } from '../helpers/compra.ts';
import { apiComprar, apiGet, CHAVE, corpoCompra } from '../helpers/parceiros.ts';

let pool: Pool;
let app: FastifyInstance;
before(async () => { pool = await prepararBanco(); await seed(pool); app = await appDeTeste(pool); });
after(async () => { await app.close(); await pool.end(); });

const NAO_AUTORIZADO = { error: 'unauthorized' };

test('parceiros: três rotas sem chave e com chave errada → 401 unauthorized', async () => {
  const e = await novoEvento(pool, { capacity: 5 });
  for (const chave of [null, 'errada', '', `${CHAVE} `]) {
    const rs = [
      await apiGet(app, '/api/partner/events', chave),
      await apiComprar(app, e, corpoCompra(), { chave }),
      await apiGet(app, '/api/partner/tickets/tkt_qualquer', chave),
    ];
    for (const r of rs) {
      assert.equal(r.statusCode, 401, `chave=${chave}`);
      assert.deepEqual(r.json(), NAO_AUTORIZADO);
      assert.match(String(r.headers['content-type']), /^application\/json/);
    }
  }
  assert.equal(await contarIngressos(pool, e), 0);
});

test('parceiros: 401 vem antes do corpo (JSON malformado, text/plain, vazio)', async () => {
  const e = await novoEvento(pool, { capacity: 5 });
  for (const chave of [null, 'errada']) {
    for (const [payload, contentType] of [['{', 'application/json'], ['oi', 'text/plain'], ['', 'application/json']]) {
      const r = await apiComprar(app, e, payload, { chave, contentType });
      assert.equal(r.statusCode, 401, `${chave} ${contentType} ${payload}`);
      assert.deepEqual(r.json(), NAO_AUTORIZADO);
    }
  }
});

test('parceiros: rota inexistente sob /api/partner → 401 sem chave, 404 com chave', async () => {
  const sem = await apiGet(app, '/api/partner/nada', null);
  assert.equal(sem.statusCode, 401);
  const com = await apiGet(app, '/api/partner/nada');
  assert.equal(com.statusCode, 404);
  assert.deepEqual(com.json(), { error: 'not_found' });
});
