import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { fazerCheckin } from '../../src/checkin/checkin.ts';
import type { Pool } from '../../src/db.ts';
import { seed } from '../../src/seed.ts';
import { prepararBanco } from '../helpers/banco.ts';
import { cancelarEventoNoBanco, novoIngresso } from '../helpers/checkin.ts';
import { novoEvento, statusDo } from '../helpers/compra.ts';

let pool: Pool;
before(async () => { pool = await prepararBanco(); await seed(pool); });
after(async () => { await pool.end(); });

const marcado = async (id: string) =>
  (await pool.query<{ checked_in: boolean }>('SELECT checked_in FROM tickets WHERE id = $1', [id])).rows[0].checked_in;

test('checkin: confirmado sem check-in → liberada; depois → já utilizado; status não muda', async () => {
  const e = await novoEvento(pool);
  const t = await novoIngresso(pool, e, 'confirmed');
  assert.equal(await fazerCheckin(pool, e, t.code), 'Entrada liberada');
  assert.equal(await fazerCheckin(pool, e, t.code), 'Ingresso já utilizado');
  assert.equal(await statusDo(pool, t.id), 'confirmed');
  assert.equal(await marcado(t.id), true);
  const { rows } = await pool.query<{ checked_in_at: Date | null }>('SELECT checked_in_at FROM tickets WHERE id = $1', [t.id]);
  assert.ok(rows[0].checked_in_at);
});

test('checkin: código normalizado (espaços e minúsculas)', async () => {
  const e = await novoEvento(pool);
  const t = await novoIngresso(pool, e, 'confirmed');
  assert.equal(await fazerCheckin(pool, e, `  ${t.code.toLowerCase()} `), 'Entrada liberada');
});

test('checkin: inexistente, vazio e de outro evento → inválido', async () => {
  const e = await novoEvento(pool);
  const outro = await novoEvento(pool);
  const t = await novoIngresso(pool, outro, 'confirmed');
  assert.equal(await fazerCheckin(pool, e, 'ZZZZZZZZ'), 'Ingresso inválido para este evento');
  assert.equal(await fazerCheckin(pool, e, ''), 'Ingresso inválido para este evento');
  assert.equal(await fazerCheckin(pool, e, t.code), 'Ingresso inválido para este evento');
  assert.equal(await marcado(t.id), false);
});

test('checkin: pendente, recusado, cancelado e estornado → não confirmado', async () => {
  const e = await novoEvento(pool, { capacity: 10 });
  for (const s of ['pending', 'declined', 'cancelled', 'refunded'] as const) {
    const t = await novoIngresso(pool, e, s);
    assert.equal(await fazerCheckin(pool, e, t.code), 'Ingresso não confirmado', s);
  }
});

test('checkin: combinações — a primeira da ordem de R10 vale', async () => {
  const e = await novoEvento(pool, { capacity: 10 });
  const pendente = await novoIngresso(pool, e, 'pending');
  const usado = await novoIngresso(pool, e, 'confirmed', true);
  const livre = await novoIngresso(pool, e, 'confirmed');
  const outro = await novoEvento(pool);
  const deOutro = await novoIngresso(pool, outro, 'confirmed');
  await cancelarEventoNoBanco(pool, e);
  for (const t of [pendente, usado, livre]) assert.equal(await fazerCheckin(pool, e, t.code), 'Evento cancelado');
  assert.equal(await fazerCheckin(pool, e, deOutro.code), 'Ingresso inválido para este evento');
  assert.equal(await fazerCheckin(pool, e, 'ZZZZZZZZ'), 'Ingresso inválido para este evento');
  assert.equal(await marcado(livre.id), false);
  // estornado já marcado: não confirmado vem antes de já utilizado
  const e2 = await novoEvento(pool);
  const estornado = await novoIngresso(pool, e2, 'refunded', true);
  assert.equal(await fazerCheckin(pool, e2, estornado.code), 'Ingresso não confirmado');
});
