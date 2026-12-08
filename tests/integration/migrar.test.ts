import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { Pool } from '../../src/db.ts';
import { migrar } from '../../src/migrar.ts';
import { prepararBanco, unico } from '../helpers/banco.ts';

let pool: Pool;
before(async () => { pool = await prepararBanco(); });
after(async () => { await pool.end(); });

test('migrar: rodar duas vezes não falha nem reaplica', async () => {
  assert.deepEqual(await migrar(pool), []);
  assert.deepEqual(await migrar(pool), []);
  const { rows } = await pool.query("SELECT count(*)::int AS n FROM schema_migrations WHERE nome = 'F01-001-usuarios.sql'");
  assert.equal(rows[0].n, 1);
});

test('migrar: aplica em ordem lexicográfica, registra e é idempotente; erro desfaz o arquivo', async () => {
  const pasta = await mkdtemp(join(tmpdir(), 'mig-'));
  const t = `tmp_mig_${unico()}`;
  try {
    await writeFile(join(pasta, 'X01-002-b.sql'), `ALTER TABLE ${t} ADD COLUMN b int;`);
    await writeFile(join(pasta, 'X01-001-a.sql'), `CREATE TABLE ${t} (a int);`);
    assert.deepEqual(await migrar(pool, pasta), ['X01-001-a.sql', 'X01-002-b.sql']);
    assert.deepEqual(await migrar(pool, pasta), []);

    await writeFile(join(pasta, 'X01-003-ruim.sql'), `ALTER TABLE ${t} ADD COLUMN c int; SELECT * FROM nao_existe;`);
    await assert.rejects(migrar(pool, pasta), /X01-003-ruim\.sql/);
    const { rows } = await pool.query(
      "SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name = $1 AND column_name = 'c'", [t]);
    assert.equal(rows[0].n, 0, 'migração com erro é desfeita');
  } finally {
    await pool.query(`DROP TABLE IF EXISTS ${t}`);
    await pool.query("DELETE FROM schema_migrations WHERE nome LIKE 'X01-%'");
    await rm(pasta, { recursive: true, force: true });
  }
});
