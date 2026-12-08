import { criarPool, type Pool } from '../../src/db.ts';
import { migrar } from '../../src/migrar.ts';

/**
 * Banco de teste: usa DATABASE_URL (definido pelo compose.gates.yaml), aplica as migrações
 * pendentes e devolve um pool. Os testes rodam um arquivo por vez (--test-concurrency=1);
 * cada teste cria os próprios dados com e-mails/nomes únicos.
 */
export async function prepararBanco(): Promise<Pool> {
  const pool = criarPool();
  await migrar(pool);
  return pool;
}

/** Esvazia todas as tabelas de domínio (preserva schema_migrations). */
export async function limparTabelas(pool: Pool): Promise<void> {
  const { rows } = await pool.query<{ tablename: string }>(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'schema_migrations'",
  );
  if (rows.length === 0) return;
  await pool.query(`TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(', ')} CASCADE`);
}

let contador = 0;
/** Sufixo único por execução para e-mails e nomes de teste. */
export function unico(): string {
  contador += 1;
  return `${Date.now().toString(36)}${process.pid.toString(36)}${contador}`;
}
