import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Executor } from '../db.ts';
import type { Usuario } from './tipos.ts';

export const COOKIE_SESSAO = 'catraca_sessao';

declare module 'fastify' {
  interface FastifyRequest {
    usuario: Usuario | null;
  }
}

export function usuarioDaSessao(req: FastifyRequest): Usuario | null {
  return req.usuario ?? null;
}

export function abrirSessao(reply: FastifyReply, usuarioId: string): void {
  reply.setCookie(COOKIE_SESSAO, usuarioId, { signed: true, httpOnly: true, sameSite: 'lax', path: '/' });
}

export function fecharSessao(reply: FastifyReply): void {
  reply.clearCookie(COOKIE_SESSAO, { path: '/' });
}

/** Lê o cookie assinado e busca o usuário; cookie ausente, adulterado ou de usuário inexistente → null. */
export async function carregarUsuario(req: FastifyRequest, db: Executor): Promise<Usuario | null> {
  const bruto = req.cookies[COOKIE_SESSAO];
  if (!bruto) return null;
  const assinado = req.unsignCookie(bruto);
  if (!assinado.valid || !assinado.value) return null;
  const { rows } = await db.query<Usuario>('SELECT id, name, email, role FROM users WHERE id = $1', [assinado.value]);
  return rows[0] ?? null;
}
