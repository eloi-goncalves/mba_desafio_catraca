import type { FastifyInstance } from 'fastify';

export const CHAVE = 'catraca-parceiro-dev';
export const CARTAO_OK = '4000000000000001';

/** Corpo JSON de compra pela API. */
export function corpoCompra(cardNumber: string = CARTAO_OK, buyerEmail = 'parceiro@example.com'): string {
  return JSON.stringify({ buyerEmail, cardNumber });
}

/** POST de compra na API de parceiros (com a chave, salvo `chave: null`). */
export function apiComprar(
  app: FastifyInstance,
  eventId: string,
  payload: string,
  o: { chave?: string | null; contentType?: string } = {},
) {
  const headers: Record<string, string> = { 'content-type': o.contentType ?? 'application/json' };
  const chave = o.chave === undefined ? CHAVE : o.chave;
  if (chave !== null) headers['x-api-key'] = chave;
  return app.inject({ method: 'POST', url: `/api/partner/events/${eventId}/purchases`, payload, headers });
}

export function apiGet(app: FastifyInstance, url: string, chave: string | null = CHAVE) {
  return app.inject({ method: 'GET', url, headers: chave === null ? {} : { 'x-api-key': chave } });
}

/** availableSeats do evento na listagem da API, ou null se ausente. */
export async function vagasNaApi(app: FastifyInstance, eventId: string): Promise<number | null> {
  const lista = (await apiGet(app, '/api/partner/events')).json() as Array<{ id: string; availableSeats: number }>;
  return lista.find((e) => e.id === eventId)?.availableSeats ?? null;
}
