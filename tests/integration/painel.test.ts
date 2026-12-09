import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Pool } from '../../src/db.ts';
import { novoId } from '../../src/ids.ts';
import { painelDoEvento } from '../../src/painel/painel.ts';
import { seed } from '../../src/seed.ts';
import { prepararBanco, unico } from '../helpers/banco.ts';
import { novoEvento } from '../helpers/compra.ts';

let pool: Pool;
before(async () => { pool = await prepararBanco(); await seed(pool); });
after(async () => { await pool.end(); });

const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXY23456789';
let seq = 0;
/** Código único de 8 caracteres do alfabeto permitido (determinístico por contador + tempo). */
function codigo(): string {
  seq += 1;
  let n = Date.now() * 1000 + seq;
  let s = '';
  for (let i = 0; i < 8; i++) { s += ALFABETO[n % ALFABETO.length]; n = Math.floor(n / ALFABETO.length); }
  return s;
}
async function ingresso(eventId: string, status: string, priceCents: number, checkedIn = false): Promise<void> {
  await pool.query(
    'INSERT INTO tickets (id, event_id, buyer_email, code, status, price_cents, checked_in) VALUES ($1, $2, $3, $4, $5, $6, $7)',
    [novoId('tkt'), eventId, `p.${unico()}@example.com`, codigo(), status, priceCents, checkedIn],
  );
}

test('painel: evento sem ingressos zera tudo e mostra a lotação toda', async () => {
  const e = await novoEvento(pool, { capacity: 4 });
  assert.deepEqual(await painelDoEvento(pool, e), {
    confirmados: 0, pendentes: 0, checkins: 0, vagasDisponiveis: 4, receitaCents: 0, estornados: 0,
  });
});

test('painel: cada número segue R12 (status, check-in, estorno, vagas)', async () => {
  const e = await novoEvento(pool, { capacity: 10 });
  await ingresso(e, 'confirmed', 10000);
  await ingresso(e, 'confirmed', 10000, true);
  await ingresso(e, 'confirmed', 15000);
  await ingresso(e, 'pending', 15000);
  await ingresso(e, 'refunded', 15000, true);
  await ingresso(e, 'declined', 15000);
  await ingresso(e, 'cancelled', 15000);
  assert.deepEqual(await painelDoEvento(pool, e), {
    confirmados: 3, pendentes: 1, checkins: 1, vagasDisponiveis: 6, receitaCents: 35000, estornados: 1,
  });
});

test('painel: receita usa o preço de cada compra, mesmo após mudança de preço do evento', async () => {
  const e = await novoEvento(pool, { capacity: 5, priceCents: 10000 });
  await ingresso(e, 'confirmed', 10000);
  await ingresso(e, 'confirmed', 10000);
  await pool.query('UPDATE events SET price_cents = 15000 WHERE id = $1', [e]);
  await ingresso(e, 'confirmed', 15000);
  assert.equal((await painelDoEvento(pool, e)).receitaCents, 35000);
});

test('painel: evento cancelado tem vagas 0', async () => {
  const e = await novoEvento(pool, { capacity: 5 });
  await ingresso(e, 'confirmed', 10000);
  await pool.query("UPDATE events SET status = 'cancelled' WHERE id = $1", [e]);
  assert.equal((await painelDoEvento(pool, e)).vagasDisponiveis, 0);
});
