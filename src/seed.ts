import type { Executor } from './db.ts';
import { gerarHash } from './contas/senha.ts';
import type { Papel } from './contas/tipos.ts';
import { novoId } from './ids.ts';

/** Contas de desenvolvimento (documentadas no README.md). Não são segredos. */
export const CONTAS_SEED: ReadonlyArray<{ name: string; email: string; senha: string; role: Papel }> = [
  { name: 'Organizador A', email: 'organizador.a@catraca.local', senha: 'catraca123', role: 'organizer' },
  { name: 'Organizador B', email: 'organizador.b@catraca.local', senha: 'catraca123', role: 'organizer' },
  { name: 'Participante Seed', email: 'participante@catraca.local', senha: 'catraca123', role: 'participant' },
];

/** Idempotente: conta já existente (pelo e-mail) não é alterada nem duplicada. */
export async function seed(db: Executor): Promise<void> {
  for (const c of CONTAS_SEED) {
    await db.query(
      `INSERT INTO users (id, name, email, password_hash, role)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO NOTHING`,
      [novoId('usr'), c.name, c.email, await gerarHash(c.senha), c.role],
    );
  }
}
