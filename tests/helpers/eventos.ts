import type { Executor } from '../../src/db.ts';

/** "AAAA-MM-DDTHH:MM" (datetime-local) daqui a `dias` dias, às 20:00. */
export function inicioEmDias(dias: number): string {
  return new Date(Date.now() + dias * 864e5).toISOString().slice(0, 10) + 'T20:00';
}

export function camposEvento(nome: string, extra: Partial<Record<string, string>> = {}): Record<string, string> {
  return { nome, inicio: inicioEmDias(30), local: 'Bar do Teste', lotacao: '2', preco: '100,00', ...extra } as Record<string, string>;
}

export async function idDoUsuario(db: Executor, email: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>('SELECT id FROM users WHERE email = $1', [email]);
  if (!rows[0]) throw new Error(`usuário não encontrado: ${email}`);
  return rows[0].id;
}

export const EMAIL_A = 'organizador.a@catraca.local';
export const EMAIL_B = 'organizador.b@catraca.local';
export const EMAIL_P = 'participante@catraca.local';
export const SENHA = 'catraca123';
