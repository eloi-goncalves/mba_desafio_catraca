import type { FastifyReply, FastifyRequest } from 'fastify';
import { layout } from '../html.ts';
import type { Papel } from './tipos.ts';

function negar(req: FastifyRequest, reply: FastifyReply): FastifyReply {
  return reply
    .code(403)
    .type('text/html; charset=utf-8')
    .send(
      layout({
        titulo: 'Acesso negado',
        usuario: req.usuario,
        corpo: '<h1>Acesso negado</h1><p>Esta área não está disponível para a sua conta.</p>',
      }),
    );
}

function exigePapel(papel: Papel) {
  return async function guarda(req: FastifyRequest, reply: FastifyReply): Promise<FastifyReply | undefined> {
    if (!req.usuario) return reply.redirect('/entrar', 303);
    if (req.usuario.role !== papel) return negar(req, reply);
    return undefined;
  };
}

/** preHandler: visitante → 303 /entrar; quem não é organizador → 403 "Acesso negado". */
export const exigeOrganizador = exigePapel('organizer');

/** preHandler: visitante → 303 /entrar; quem não é participante → 403 "Acesso negado". */
export const exigeParticipante = exigePapel('participant');

export function ehAreaOrganizador(url: string): boolean {
  const caminho = url.split('?')[0];
  return caminho === '/organizador' || caminho.startsWith('/organizador/');
}
