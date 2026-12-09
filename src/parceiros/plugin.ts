import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { reservarIngresso } from '../compra/reserva.ts';
import { ErroCompra } from '../compra/tipos.ts';
import type { Pool } from '../db.ts';
import { lerJson, validarCorpoCompra } from './compra.ts';
import { eventosParaParceiros } from './eventos.ts';
import { ingressoPorId, serializarIngresso } from './ingressos.ts';

// API de parceiros: contrato fixo (rotas, campos, status, códigos de erro e ordem 401 → 422 → 404 → 409).

function erro(reply: FastifyReply, status: number, codigo: string): FastifyReply {
  return reply.code(status).type('application/json; charset=utf-8').send({ error: codigo });
}

const resumo = (s: string) => createHash('sha256').update(s).digest();

/** Comparação em tempo constante (via resumo de tamanho fixo). */
function chaveConfere(recebida: unknown, chave: string): boolean {
  return typeof recebida === 'string' && timingSafeEqual(resumo(recebida), resumo(chave));
}

const JSON_CT = /^application\/json\s*(;|$)/i;

/** Plugin encapsulado; registrar com `{ prefix: '/api/partner' }`. */
export async function rotasParceiros(app: FastifyInstance, o: { pool: Pool; chave: string }): Promise<void> {
  // O corpo chega cru (qualquer Content-Type) e é interpretado na rota: o framework nunca responde 400/415.
  app.removeAllContentTypeParsers();
  app.addContentTypeParser('*', { parseAs: 'string' }, (_req, corpo, feito) => feito(null, corpo));

  // Chave antes de qualquer leitura do corpo (onRequest roda antes do parse).
  app.addHook('onRequest', async (req, reply) => {
    if (!chaveConfere(req.headers['x-api-key'], o.chave)) return erro(reply, 401, 'unauthorized');
  });

  // Erros do framework no corpo (tamanho, conteúdo, parse) → 422; o resto → 500.
  app.setErrorHandler((e: { statusCode?: number }, req, reply) => {
    const status = e.statusCode ?? 500;
    if (status >= 400 && status < 500) return erro(reply, 422, 'invalid_request');
    req.log.error(e);
    return erro(reply, 500, 'internal_error');
  });

  app.setNotFoundHandler((_req, reply) => erro(reply, 404, 'not_found'));

  app.get('/events', async () => eventosParaParceiros(o.pool));

  app.post<{ Params: { eventId: string } }>('/events/:eventId/purchases', async (req, reply) => {
    const ct = req.headers['content-type'];
    const corpo = typeof ct === 'string' && JSON_CT.test(ct) ? validarCorpoCompra(lerJson(req.body)) : null;
    if (!corpo) return erro(reply, 422, 'invalid_request');
    try {
      const t = await reservarIngresso(o.pool, req.params.eventId, { userId: null, email: corpo.buyerEmail }, corpo.cardNumber);
      return reply.code(202).send({ ticketId: t.id, code: t.code, status: t.status });
    } catch (e) {
      if (!(e instanceof ErroCompra)) throw e;
      if (e.codigo === 'evento_indisponivel') return erro(reply, 404, 'event_not_available');
      if (e.codigo === 'esgotado') return erro(reply, 409, 'sold_out');
      return erro(reply, 422, 'invalid_request');
    }
  });

  app.get<{ Params: { ticketId: string } }>('/tickets/:ticketId', async (req, reply) => {
    const t = await ingressoPorId(o.pool, req.params.ticketId);
    if (!t) return erro(reply, 404, 'ticket_not_found');
    return serializarIngresso(t);
  });
}
