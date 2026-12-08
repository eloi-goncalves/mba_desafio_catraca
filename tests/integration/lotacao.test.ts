import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { Pool } from '../../src/db.ts';
import { reservarIngresso } from '../../src/compra/reserva.ts';
import { seed } from '../../src/seed.ts';
import { appDeTeste, entrar, form } from '../helpers/app.ts';
import { prepararBanco } from '../helpers/banco.ts';
import { novoEvento } from '../helpers/compra.ts';
import { camposEvento, EMAIL_A, SENHA } from '../helpers/eventos.ts';

let pool: Pool;
let app: FastifyInstance;
let a: string;
before(async () => {
  pool = await prepararBanco();
  await seed(pool);
  app = await appDeTeste(pool);
  a = await entrar(app, EMAIL_A, SENHA);
});
after(async () => { await app.close(); await pool.end(); });

const editar = (e: string, lotacao: string, preco = '100,00') => {
  const f = form(camposEvento('Show Editado', { lotacao, preco }));
  return app.inject({ method: 'POST', url: `/organizador/eventos/${e}/editar`, payload: f.payload,
    headers: { ...f.headers, cookie: a } });
};
const capacidade = async (e: string) =>
  (await pool.query<{ capacity: number }>('SELECT capacity FROM events WHERE id = $1', [e])).rows[0].capacity;

test('compra: lotação nunca abaixo das vagas ocupadas na edição (2 ocupadas: 1 rejeita; 2 e 3 aceitam)', async () => {
  const e = await novoEvento(pool, { capacity: 2 });
  await reservarIngresso(pool, e, { userId: null, email: 'x@example.com' }, '4000000000000003');
  const t = await reservarIngresso(pool, e, { userId: null, email: 'y@example.com' }, '4000000000000003');
  await pool.query("UPDATE tickets SET status = 'confirmed' WHERE id = $1", [t.id]);
  const r1 = await editar(e, '1');
  assert.equal(r1.statusCode, 422);
  assert.ok(r1.body.includes('<ul class="erros"><li class="erro">A lotação não pode ser menor que as vagas ocupadas (2)</li></ul>'), r1.body);
  assert.equal(await capacidade(e), 2);
  assert.equal((await editar(e, '2')).statusCode, 303);
  assert.equal((await editar(e, '3')).statusCode, 303);
  assert.equal(await capacidade(e), 3);
});

test('compra: recusados não contam na checagem de lotação', async () => {
  const e = await novoEvento(pool, { capacity: 2 });
  const t = await reservarIngresso(pool, e, { userId: null, email: 'x@example.com' }, '4000000000000003');
  await reservarIngresso(pool, e, { userId: null, email: 'y@example.com' }, '4000000000000003');
  await pool.query("UPDATE tickets SET status = 'declined' WHERE id = $1", [t.id]);
  assert.equal((await editar(e, '1')).statusCode, 303);
  assert.equal(await capacidade(e), 1);
});

test('compra: preço congelado — mudança de preço só vale para compras seguintes', async () => {
  const e = await novoEvento(pool, { capacity: 5, priceCents: 10000 });
  const t1 = await reservarIngresso(pool, e, { userId: null, email: 'x@example.com' }, '4000000000000003');
  assert.equal((await editar(e, '5', '150,00')).statusCode, 303);
  const t2 = await reservarIngresso(pool, e, { userId: null, email: 'x@example.com' }, '4000000000000003');
  const { rows } = await pool.query<{ price_cents: number }>(
    'SELECT price_cents FROM tickets WHERE event_id = $1 ORDER BY created_at', [e]);
  assert.deepEqual(rows.map((r) => r.price_cents), [10000, 15000]);
  assert.equal(t1.priceCents, 10000);
  assert.equal(t2.priceCents, 15000);
});
