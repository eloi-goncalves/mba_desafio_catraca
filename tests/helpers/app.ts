import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { construirApp } from '../../src/app.ts';
import type { Pool } from '../../src/db.ts';

export async function appDeTeste(pool: Pool): Promise<FastifyInstance> {
  const app = await construirApp({ pool, sessionSecret: 'teste' });
  await app.ready();
  return app;
}

/** Extrai o cookie de sessão de uma resposta (`catraca_sessao=...`), ou null. */
export function cookieDe(res: LightMyRequestResponse): string | null {
  const c = res.cookies.find((x) => x.name === 'catraca_sessao');
  return c && c.value ? `catraca_sessao=${c.value}` : null;
}

export function form(dados: Record<string, string>): { payload: string; headers: Record<string, string> } {
  return {
    payload: new URLSearchParams(dados).toString(),
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
  };
}

/** Faz login via inject e devolve o header Cookie da sessão. */
export async function entrar(app: FastifyInstance, email: string, senha: string): Promise<string> {
  const res = await app.inject({ method: 'POST', url: '/entrar', ...form({ email, senha }) });
  const cookie = cookieDe(res);
  if (res.statusCode !== 303 || !cookie) throw new Error(`login falhou para ${email}: ${res.statusCode}`);
  return cookie;
}

/** Cadastra um participante via inject e devolve o header Cookie da sessão. */
export async function cadastrar(app: FastifyInstance, nome: string, email: string, senha: string): Promise<string> {
  const res = await app.inject({ method: 'POST', url: '/cadastro', ...form({ nome, email, senha }) });
  const cookie = cookieDe(res);
  if (res.statusCode !== 303 || !cookie) throw new Error(`cadastro falhou para ${email}: ${res.statusCode}`);
  return cookie;
}
