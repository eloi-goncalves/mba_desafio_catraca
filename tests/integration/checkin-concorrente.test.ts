import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { fazerCheckin } from '../../src/checkin/checkin.ts';
import type { Pool } from '../../src/db.ts';
import { seed } from '../../src/seed.ts';
import { prepararBanco } from '../helpers/banco.ts';
import { novoIngresso } from '../helpers/checkin.ts';
import { novoEvento } from '../helpers/compra.ts';

let pool: Pool;
before(async () => { pool = await prepararBanco(); await seed(pool); });
after(async () => { await pool.end(); });

test('checkin: 10 tentativas simultâneas do mesmo código → 1 liberada e 9 já utilizado', async () => {
  const e = await novoEvento(pool);
  const t = await novoIngresso(pool, e, 'confirmed');
  const r = await Promise.all(Array.from({ length: 10 }, () => fazerCheckin(pool, e, t.code)));
  assert.equal(r.filter((x) => x === 'Entrada liberada').length, 1);
  assert.equal(r.filter((x) => x === 'Ingresso já utilizado').length, 9);
});
