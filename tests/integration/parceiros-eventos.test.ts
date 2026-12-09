import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { Pool } from '../../src/db.ts';
import { reservarIngresso } from '../../src/compra/reserva.ts';
import { publicarEvento } from '../../src/eventos/repo.ts';
import { seed } from '../../src/seed.ts';
import { appDeTeste } from '../helpers/app.ts';
import { prepararBanco, unico } from '../helpers/banco.ts';
import { novoEvento } from '../helpers/compra.ts';
import { EMAIL_A, idDoUsuario } from '../helpers/eventos.ts';
import { apiGet, vagasNaApi } from '../helpers/parceiros.ts';

let pool: Pool;
let app: FastifyInstance;
before(async () => { pool = await prepararBanco(); await seed(pool); app = await appDeTeste(pool); });
after(async () => { await app.close(); await pool.end(); });

test('parceiros: listagem — rascunho fora; publicado com os campos do contrato (XF-06)', async () => {
  const nome = `Jazz ${unico()}`;
  const e = await novoEvento(pool, { capacity: 2, priceCents: 10000, rascunho: true, nome });
  assert.equal(await vagasNaApi(app, e), null);

  await publicarEvento(pool, e, await idDoUsuario(pool, EMAIL_A));
  const r = await apiGet(app, '/api/partner/events');
  assert.equal(r.statusCode, 200);
  assert.match(String(r.headers['content-type']), /^application\/json/);
  const item = (r.json() as Array<Record<string, unknown>>).find((x) => x.id === e);
  assert.ok(item);
  assert.deepEqual(Object.keys(item), ['id', 'name', 'startsAt', 'priceCents', 'availableSeats']);
  // novoEvento cria em 2030-03-15T20:00 (datetime-local em São Paulo).
  assert.deepEqual(item, { id: e, name: nome, startsAt: '2030-03-15T20:00:00-03:00', priceCents: 10000, availableSeats: 2 });
});

test('parceiros: availableSeats = vagas de R05 (pendente + confirmado ocupam); cancelado fora', async () => {
  const e = await novoEvento(pool, { capacity: 5 });
  await reservarIngresso(pool, e, { userId: null, email: 'p@example.com' }, '4000000000000003');
  const t = await reservarIngresso(pool, e, { userId: null, email: 'c@example.com' }, '4000000000000001');
  await pool.query("UPDATE tickets SET status = 'confirmed' WHERE id = $1", [t.id]);
  await reservarIngresso(pool, e, { userId: null, email: 'd@example.com' }, '4000000000000002');
  await pool.query("UPDATE tickets SET status = 'declined' WHERE event_id = $1 AND buyer_email = 'd@example.com'", [e]);
  assert.equal(await vagasNaApi(app, e), 3);

  await pool.query("UPDATE events SET status = 'cancelled' WHERE id = $1", [e]);
  assert.equal(await vagasNaApi(app, e), null);
});
