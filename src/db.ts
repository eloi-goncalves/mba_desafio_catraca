import pg from 'pg';
import { lerConfig } from './config.ts';

export type Pool = pg.Pool;
export type PoolClient = pg.PoolClient;
export type Executor = pg.Pool | pg.PoolClient;

export function criarPool(url: string = lerConfig().databaseUrl): pg.Pool {
  return new pg.Pool({ connectionString: url, max: 20 });
}

export async function comTransacao<T>(pool: pg.Pool, fn: (tx: pg.PoolClient) => Promise<T>): Promise<T> {
  const tx = await pool.connect();
  try {
    await tx.query('BEGIN');
    const resultado = await fn(tx);
    await tx.query('COMMIT');
    return resultado;
  } catch (erro) {
    await tx.query('ROLLBACK').catch(() => undefined);
    throw erro;
  } finally {
    tx.release();
  }
}
