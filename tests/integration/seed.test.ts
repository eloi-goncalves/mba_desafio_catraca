import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { conferirSenha } from '../../src/contas/senha.ts';
import type { Pool } from '../../src/db.ts';
import { CONTAS_SEED, seed } from '../../src/seed.ts';
import { prepararBanco } from '../helpers/banco.ts';

let pool: Pool;
before(async () => { pool = await prepararBanco(); });
after(async () => { await pool.end(); });

test('seed: rodar duas vezes cria exatamente organizador A, organizador B e um participante', async () => {
  await seed(pool);
  const { rows: antes } = await pool.query('SELECT id, password_hash FROM users WHERE email = ANY($1) ORDER BY email',
    [CONTAS_SEED.map((c) => c.email)]);
  await seed(pool);
  const { rows } = await pool.query<{ id: string; email: string; role: string; name: string; password_hash: string }>(
    'SELECT id, name, email, role, password_hash FROM users WHERE email = ANY($1) ORDER BY email',
    [CONTAS_SEED.map((c) => c.email)],
  );
  assert.deepEqual(rows.map((r) => [r.email, r.role, r.name]), [
    ['organizador.a@catraca.local', 'organizer', 'Organizador A'],
    ['organizador.b@catraca.local', 'organizer', 'Organizador B'],
    ['participante@catraca.local', 'participant', 'Participante Seed'],
  ]);
  assert.deepEqual(rows.map((r) => [r.id, r.password_hash]), antes.map((r) => [r.id, r.password_hash]),
    'segunda rodada não altera as contas');
  for (const r of rows) {
    assert.ok(r.password_hash.startsWith('scrypt:'));
    assert.equal(await conferirSenha('catraca123', r.password_hash), true);
  }
});
