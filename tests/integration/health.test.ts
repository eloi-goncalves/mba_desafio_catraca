import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { Pool } from '../../src/db.ts';
import { appDeTeste } from '../helpers/app.ts';
import { prepararBanco } from '../helpers/banco.ts';

let pool: Pool;
let app: FastifyInstance;
before(async () => { pool = await prepararBanco(); app = await appDeTeste(pool); });
after(async () => { await app.close(); await pool.end(); });

test('health: GET /health → 200 {"status":"ok"}', async () => {
  const res = await app.inject({ method: 'GET', url: '/health' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), { status: 'ok' });
});

test('health: GET / mostra o layout com Entrar para visitante', async () => {
  const res = await app.inject({ method: 'GET', url: '/' });
  assert.equal(res.statusCode, 200);
  assert.match(res.body, />Entrar</);
});
