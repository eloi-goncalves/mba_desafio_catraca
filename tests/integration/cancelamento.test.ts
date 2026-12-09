import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Pool } from '../../src/db.ts';
import { cancelarEvento } from '../../src/cancelamento/cancelamento.ts';
import { reservarIngresso, vagasDisponiveis } from '../../src/compra/reserva.ts';
import { seed } from '../../src/seed.ts';
import { prepararBanco } from '../helpers/banco.ts';
import { novoEvento, statusDo } from '../helpers/compra.ts';
import { EMAIL_A, EMAIL_B, idDoUsuario } from '../helpers/eventos.ts';

// cancelarEvento direto no banco (sem worker): os status de origem são preparados por SQL.
let pool: Pool;
let a: string;
let b: string;
before(async () => {
  pool = await prepararBanco();
  await seed(pool);
  a = await idDoUsuario(pool, EMAIL_A);
  b = await idDoUsuario(pool, EMAIL_B);
});
after(async () => { await pool.end(); });

const comprador = { userId: null, email: 'cancel@example.com' };
const statusEvento = async (id: string) =>
  (await pool.query<{ status: string }>('SELECT status FROM events WHERE id = $1', [id])).rows[0].status;

test('cancelamento: confirmados → refunded, pendentes → cancelled, recusados intactos; vagas 0', async () => {
  const e = await novoEvento(pool, { capacity: 5 });
  const conf = await reservarIngresso(pool, e, comprador, '4000000000000001');
  const pend = await reservarIngresso(pool, e, comprador, '4000000000000003');
  const rec = await reservarIngresso(pool, e, comprador, '4000000000000002');
  await pool.query("UPDATE tickets SET status = 'confirmed' WHERE id = $1", [conf.id]);
  await pool.query("UPDATE tickets SET status = 'declined' WHERE id = $1", [rec.id]);

  assert.equal(await cancelarEvento(pool, e, a), 'cancelado');
  assert.equal(await statusEvento(e), 'cancelled');
  assert.equal(await statusDo(pool, conf.id), 'refunded');
  assert.equal(await statusDo(pool, pend.id), 'cancelled');
  assert.equal(await statusDo(pool, rec.id), 'declined');
  assert.equal(await vagasDisponiveis(pool, e), 0);
});

test('cancelamento: rascunho → nao_publicado; já cancelado → nao_publicado (irreversível)', async () => {
  const r = await novoEvento(pool, { rascunho: true });
  assert.equal(await cancelarEvento(pool, r, a), 'nao_publicado');
  assert.equal(await statusEvento(r), 'draft');
  const e = await novoEvento(pool);
  assert.equal(await cancelarEvento(pool, e, a), 'cancelado');
  assert.equal(await cancelarEvento(pool, e, a), 'nao_publicado');
  assert.equal(await statusEvento(e), 'cancelled');
});

test('cancelamento: outro organizador ou inexistente → nao_encontrado, sem efeito (R13)', async () => {
  const e = await novoEvento(pool, { capacity: 2 });
  const t = await reservarIngresso(pool, e, comprador, '4000000000000003');
  assert.equal(await cancelarEvento(pool, e, b), 'nao_encontrado');
  assert.equal(await cancelarEvento(pool, 'evt_naoexiste', a), 'nao_encontrado');
  assert.equal(await statusEvento(e), 'published');
  assert.equal(await statusDo(pool, t.id), 'pending');
});
