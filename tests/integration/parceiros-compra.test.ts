import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { Pool } from '../../src/db.ts';
import { seed } from '../../src/seed.ts';
import { appDeTeste } from '../helpers/app.ts';
import { prepararBanco } from '../helpers/banco.ts';
import { contarIngressos, novoEvento } from '../helpers/compra.ts';
import { apiComprar, corpoCompra, vagasNaApi } from '../helpers/parceiros.ts';

let pool: Pool;
let app: FastifyInstance;
before(async () => { pool = await prepararBanco(); await seed(pool); app = await appDeTeste(pool); });
after(async () => { await app.close(); await pool.end(); });

const INVALIDO = { error: 'invalid_request' };

test('parceiros: compra válida → 202 {ticketId, code, status: pending}, ocupa vaga, sem conta', async () => {
  const e = await novoEvento(pool, { capacity: 2 });
  const r = await apiComprar(app, e, corpoCompra('4000000000000003', 'ana@example.com'));
  assert.equal(r.statusCode, 202);
  assert.match(String(r.headers['content-type']), /^application\/json/);
  const b = r.json() as Record<string, unknown>;
  assert.deepEqual(Object.keys(b), ['ticketId', 'code', 'status']);
  assert.equal(b.status, 'pending');
  assert.match(String(b.ticketId), /^tkt_/);
  assert.match(String(b.code), /^[A-Z2-9]{8}$/);
  assert.equal(await vagasNaApi(app, e), 1);
  const { rows } = await pool.query('SELECT user_id, buyer_email, status FROM tickets WHERE id = $1', [b.ticketId]);
  assert.deepEqual(rows[0], { user_id: null, buyer_email: 'ana@example.com', status: 'pending' });
});

test('parceiros: corpo inválido → 422 invalid_request (nunca 400/415), sem criar ingresso', async () => {
  const e = await novoEvento(pool, { capacity: 5 });
  const casos: Array<[string, string]> = [
    ['{', 'application/json'],
    ['', 'application/json'],
    ['null', 'application/json'],
    ['[]', 'application/json'],
    ['"x"', 'application/json'],
    ['oi', 'text/plain'],
    [corpoCompra(), 'text/plain'],
    ['buyerEmail=a%40example.com&cardNumber=4000000000000001', 'application/x-www-form-urlencoded'],
    [corpoCompra('123'), 'application/json'],
    ['{"buyerEmail":"a@example.com","cardNumber":4000000000000001}', 'application/json'],
    ['{"cardNumber":"4000000000000001"}', 'application/json'],
    ['{"buyerEmail":"a@example.com"}', 'application/json'],
    [corpoCompra('4000000000000001', 'nao-e-email'), 'application/json'],
    [corpoCompra('4000 0000 0000 0001'), 'application/json'],
  ];
  for (const [payload, contentType] of casos) {
    const r = await apiComprar(app, e, payload, { contentType });
    assert.equal(r.statusCode, 422, `${contentType} ${payload}`);
    assert.deepEqual(r.json(), INVALIDO);
  }
  const grande = JSON.stringify({ buyerEmail: 'a@example.com', cardNumber: '4000000000000001', x: 'a'.repeat(2_000_000) });
  const r = await apiComprar(app, e, grande);
  assert.equal(r.statusCode, 422);
  assert.equal(await contarIngressos(pool, e), 0);
});

test('parceiros: ordem 422 → 404 → 409', async () => {
  // Corpo inválido em evento inexistente → 422 (corpo antes do evento).
  let r = await apiComprar(app, 'evt_naoexiste', '{"buyerEmail":"x","cardNumber":"123"}');
  assert.equal(r.statusCode, 422);
  assert.deepEqual(r.json(), INVALIDO);

  // Corpo válido: inexistente, rascunho (com vaga) e cancelado → 404.
  const rasc = await novoEvento(pool, { capacity: 5, rascunho: true });
  const canc = await novoEvento(pool, { capacity: 5 });
  await pool.query("UPDATE events SET status = 'cancelled' WHERE id = $1", [canc]);
  for (const e of ['evt_naoexiste', rasc, canc]) {
    r = await apiComprar(app, e, corpoCompra());
    assert.equal(r.statusCode, 404, e);
    assert.deepEqual(r.json(), { error: 'event_not_available' });
  }
  // Corpo inválido em rascunho → 422.
  r = await apiComprar(app, rasc, corpoCompra('123'));
  assert.equal(r.statusCode, 422);

  // Lotado: válido → 409; inválido → 422.
  const lot = await novoEvento(pool, { capacity: 1 });
  assert.equal((await apiComprar(app, lot, corpoCompra('4000000000000003'))).statusCode, 202);
  r = await apiComprar(app, lot, corpoCompra());
  assert.equal(r.statusCode, 409);
  assert.deepEqual(r.json(), { error: 'sold_out' });
  assert.equal((await apiComprar(app, lot, corpoCompra('123'))).statusCode, 422);
  assert.equal(await contarIngressos(pool, lot), 1);
});

test('parceiros: compras repetidas com o mesmo e-mail são aceitas (sem dedup)', async () => {
  const e = await novoEvento(pool, { capacity: 3 });
  for (let i = 0; i < 3; i++) assert.equal((await apiComprar(app, e, corpoCompra())).statusCode, 202);
  assert.equal(await vagasNaApi(app, e), 0);
});
