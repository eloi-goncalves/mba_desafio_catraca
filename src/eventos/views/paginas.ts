import type { FastifyReply, FastifyRequest } from 'fastify';
import { layout } from '../../html.ts';

export function pagina(req: FastifyRequest, reply: FastifyReply, codigo: number, titulo: string, corpo: string): FastifyReply {
  return reply.code(codigo).type('text/html; charset=utf-8').send(layout({ titulo, usuario: req.usuario, corpo }));
}

/** 404 genérico: mesma página para inexistente e para evento de outro organizador (R13), sem nenhum dado. */
export function naoEncontrado(req: FastifyRequest, reply: FastifyReply): FastifyReply {
  return pagina(req, reply, 404, 'Página não encontrada',
    '<h1>Página não encontrada</h1><p>O endereço não existe ou não está disponível.</p>');
}
