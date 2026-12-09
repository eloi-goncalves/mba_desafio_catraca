import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Pool } from '../../src/db.ts';
import { ocupadas, reservarIngresso, vagasDisponiveis } from '../../src/compra/reserva.ts';
import { ErroCompra } from '../../src/compra/tipos.ts';
import { seed } from '../../src/seed.ts';
import { prepararBanco } from '../helpers/banco.ts';
import { contarIngressos, novoEvento } from '../helpers/compra.ts';

let pool: Pool;
before(async () => { pool = await prepararBanco(); await seed(pool); });
after(async () => { await pool.end(); });

const comprador = { userId: null, email: 'comprador@example.com' };
const codigoDe = async (p: Promise<unknown>) => {
  try { await p; return 'ok'; } catch (e) { if (e instanceof ErroCompra) return e.codigo; throw e; }
};

test('compra: reserva nasce pending com o preço do evento e grava a solicitação ao gateway', async () => {
  const e = await novoEvento(pool, { capacity: 3, priceCents: 12345 });
  const t = await reservarIngresso(pool, e, comprador, '4000000000000001');
  assert.match(t.id, /^tkt_[a-z0-9]{10}$/);
  assert.equal(t.status, 'pending');
  assert.equal(t.priceCents, 12345);
  assert.equal(t.checkedIn, false);
  assert.equal(t.userId, null);
  assert.equal(t.buyerEmail, 'comprador@example.com');
  assert.match(t.code, /^[A-HJKMNP-Y2-9]{8}$/);
  const { rows } = await pool.query('SELECT last4 FROM payment_requests WHERE ticket_id = $1', [t.id]);
  assert.deepEqual(rows, [{ last4: '0001' }]);
});

test('compra: cartão inválido → cartao_invalido, nada em tickets nem payment_requests', async () => {
  const e = await novoEvento(pool);
  for (const c of ['123', '40000000000000011', '400000000000000a', '']) {
    assert.equal(await codigoDe(reservarIngresso(pool, e, comprador, c)), 'cartao_invalido');
  }
  // cartão inválido vem antes do evento: mesmo em evento inexistente
  assert.equal(await codigoDe(reservarIngresso(pool, 'evt_naoexiste', comprador, '123')), 'cartao_invalido');
  assert.equal(await contarIngressos(pool, e), 0);
  const { rows } = await pool.query(
    'SELECT count(*)::int AS n FROM payment_requests p LEFT JOIN tickets t ON t.id = p.ticket_id WHERE t.event_id = $1', [e]);
  assert.equal(rows[0].n, 0);
});

test('compra: rascunho, cancelado e inexistente → evento_indisponivel', async () => {
  const r = await novoEvento(pool, { rascunho: true });
  const c = await novoEvento(pool);
  await pool.query("UPDATE events SET status = 'cancelled' WHERE id = $1", [c]);
  for (const id of [r, c, 'evt_naoexiste']) {
    assert.equal(await codigoDe(reservarIngresso(pool, id, comprador, '4000000000000001')), 'evento_indisponivel');
  }
  assert.equal(await contarIngressos(pool, r) + await contarIngressos(pool, c), 0);
});

test('compra: vagas = lotação − (pendentes + confirmados); lotação cheia → esgotado; cancelado → 0', async () => {
  const e = await novoEvento(pool, { capacity: 3 });
  assert.equal(await vagasDisponiveis(pool, e), 3);
  const t1 = await reservarIngresso(pool, e, comprador, '4000000000000001');
  const t2 = await reservarIngresso(pool, e, comprador, '4000000000000001');
  const t3 = await reservarIngresso(pool, e, comprador, '4000000000000001');
  await pool.query("UPDATE tickets SET status = 'confirmed' WHERE id = $1", [t1.id]);
  assert.equal(await ocupadas(pool, e), 3);
  assert.equal(await vagasDisponiveis(pool, e), 0);
  assert.equal(await codigoDe(reservarIngresso(pool, e, comprador, '4000000000000001')), 'esgotado');
  assert.equal(await contarIngressos(pool, e), 3);
  // recusado, cancelado e estornado não ocupam vaga
  await pool.query("UPDATE tickets SET status = 'declined' WHERE id = $1", [t2.id]);
  await pool.query("UPDATE tickets SET status = 'refunded' WHERE id = $1", [t3.id]);
  assert.equal(await ocupadas(pool, e), 1);
  assert.equal(await vagasDisponiveis(pool, e), 2);
  await pool.query("UPDATE events SET status = 'cancelled' WHERE id = $1", [e]);
  assert.equal(await vagasDisponiveis(pool, e), 0);
  assert.equal(await vagasDisponiveis(pool, 'evt_naoexiste'), 0);
});

test('compra: mesmo comprador pode comprar mais de uma vez; códigos distintos', async () => {
  const e = await novoEvento(pool, { capacity: 5 });
  const ts = [];
  for (let i = 0; i < 5; i++) ts.push(await reservarIngresso(pool, e, comprador, '4000000000000001'));
  assert.equal(new Set(ts.map((t) => t.code)).size, 5);
});

test('compra: CHECK do código rejeita ZZZZZZZZ e índice único em code', async () => {
  const e = await novoEvento(pool);
  await assert.rejects(
    pool.query("INSERT INTO tickets (id, event_id, buyer_email, code, price_cents) VALUES ('tkt_zzzzzzzzzz', $1, 'x@x', 'ZZZZZZZZ', 100)", [e]),
    /check/i,
  );
  const t = await reservarIngresso(pool, e, comprador, '4000000000000001');
  await assert.rejects(
    pool.query("INSERT INTO tickets (id, event_id, buyer_email, code, price_cents) VALUES ('tkt_dupdupdup0', $1, 'x@x', $2, 100)", [e, t.code]),
    (err: { code?: string }) => err.code === '23505',
  );
});
