import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Pool } from './db.ts';

const PASTA_PADRAO = fileURLToPath(new URL('../migrations/', import.meta.url));
const TRAVA = 727274;

/**
 * Aplica, em ordem lexicográfica, os arquivos `migrations/*.sql` ainda não registrados em
 * `schema_migrations`. Cada arquivo roda numa transação; o processo todo fica sob
 * `pg_advisory_lock` para não haver corrida entre processos. Devolve os nomes aplicados.
 */
export async function migrar(pool: Pool, pasta: string = PASTA_PADRAO): Promise<string[]> {
  const arquivos = (await readdir(pasta)).filter((f) => f.endsWith('.sql')).sort();
  const cliente = await pool.connect();
  const aplicadas: string[] = [];
  try {
    await cliente.query('SELECT pg_advisory_lock($1)', [TRAVA]);
    try {
      await cliente.query(
        'CREATE TABLE IF NOT EXISTS schema_migrations (nome text PRIMARY KEY, aplicada_em timestamptz NOT NULL DEFAULT now())',
      );
      const { rows } = await cliente.query<{ nome: string }>('SELECT nome FROM schema_migrations');
      const feitas = new Set(rows.map((r) => r.nome));
      for (const arquivo of arquivos) {
        if (feitas.has(arquivo)) continue;
        const sql = await readFile(join(pasta, arquivo), 'utf8');
        try {
          await cliente.query('BEGIN');
          await cliente.query(sql);
          await cliente.query('INSERT INTO schema_migrations (nome) VALUES ($1)', [arquivo]);
          await cliente.query('COMMIT');
        } catch (erro) {
          await cliente.query('ROLLBACK').catch(() => undefined);
          throw new Error(`falha na migração ${arquivo}: ${(erro as Error).message}`, { cause: erro });
        }
        aplicadas.push(arquivo);
      }
    } finally {
      await cliente.query('SELECT pg_advisory_unlock($1)', [TRAVA]);
    }
  } finally {
    cliente.release();
  }
  return aplicadas;
}
