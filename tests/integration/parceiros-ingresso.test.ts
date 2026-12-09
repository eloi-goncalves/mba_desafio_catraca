import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { Pool } from '../../src/db.ts';
import { seed } from '../../src/seed.ts';
import { appDeTeste, entrar, form } from '../helpers/app.ts';
import { prepararBanco } from '../helpers/banco.ts';
import { novoEvento } from '../helpers/compra.ts';
import { EMAIL_P, SENHA } from '../helpers/eventos.ts';
import { apiComprar, apiGet, corpoCompra } from '../helpers/parceiros.ts';

let pool: Pool;
let app: FastifyInstance;
before(async () => { pool = await prepararBanco(); await seed(pool); app = await appDeTeste(pool); });
after(async () => { await app.close(); await pool.end(); });

test('parceiros: consulta de ingresso comprado pela API → 200 com as 5 chaves', async () => {
  const e = await novoEvento(pool, { capacity: 2 });
  const compra = (await apiComprar(app, e, corpoCompra())).json() as { ticketId: string; code: string };
  const r = await apiGet(app, `/api/partner/tickets/${compra.ticketId}`);
  assert.equal(r.statusCode, 200);
  assert.match(String(r.headers['content-type']), /^application\/json/);
  const b = r.json() as Record<string, unknown>;
  assert.deepEqual(Object.keys(b), ['ticketId', 'code', 'eventId', 'status', 'checkedIn']);
  assert.deepEqual(b, { ticketId: compra.ticketId, code: compra.code, eventId: e, status: 'pending', checkedIn: false });

  await pool.query("UPDATE tickets SET status = 'confirmed', checked_in = true WHERE id = $1", [compra.ticketId]);
  const depois = (await apiGet(app, `/api/partner/tickets/${compra.ticketId}`)).json() as Record<string, unknown>;
  assert.equal(depois.status, 'confirmed');
  assert.equal(depois.checkedIn, true);
});

test('parceiros: ingresso comprado na vitrine também é consultável pela API', async () => {
  const e = await novoEvento(pool, { capacity: 2 });
  const p = await entrar(app, EMAIL_P, SENHA);
  const c = await app.inject({ method: 'POST', url: `/eventos/${e}/comprar`, ...form({ cartao: '4000000000000001' }),
    headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: p } });
  assert.equal(c.statusCode, 303);
  const { rows } = await pool.query<{ id: string; code: string }>('SELECT id, code FROM tickets WHERE event_id = $1', [e]);
  const r = await apiGet(app, `/api/partner/tickets/${rows[0].id}`);
  assert.equal(r.statusCode, 200);
  assert.deepEqual(r.json(), { ticketId: rows[0].id, code: rows[0].code, eventId: e, status: 'pending', checkedIn: false });
});

test('parceiros: ingresso inexistente → 404 ticket_not_found', async () => {
  const r = await apiGet(app, '/api/partner/tickets/tkt_naoexiste');
  assert.equal(r.statusCode, 404);
  assert.deepEqual(r.json(), { error: 'ticket_not_found' });
});
