import cookie from '@fastify/cookie';
import formbody from '@fastify/formbody';
import Fastify, { type FastifyInstance } from 'fastify';
import { lerConfig } from './config.ts';
import type { Pool } from './db.ts';
import { ehAreaOrganizador, exigeOrganizador } from './contas/guardas.ts';
import { registrarRotasCancelamento } from './cancelamento/rotas.ts';
import { registrarRotasContas } from './contas/rotas.ts';
import { registrarRotasCheckin } from './checkin/rotas.ts';
import { carregarUsuario } from './contas/sessao.ts';
import { registrarValidacaoDeLotacao } from './compra/lotacao.ts';
import { registrarRespostaDoGateway } from './compra/resposta-gateway.ts';
import { registrarRotasCompra } from './compra/rotas.ts';
import { registrarRotasOrganizador } from './eventos/rotas-organizador.ts';
import { registrarRotasVitrine } from './eventos/rotas-vitrine.ts';
import { rotasParceiros } from './parceiros/plugin.ts';

export interface OpcoesApp {
  pool: Pool;
  sessionSecret?: string;
  /** Chave da API de parceiros; padrão: PARTNER_API_KEY do ambiente. */
  partnerApiKey?: string;
  logger?: boolean;
}

export async function construirApp(o: OpcoesApp): Promise<FastifyInstance> {
  const app = Fastify({ logger: o.logger ?? false });
  await app.register(cookie, { secret: o.sessionSecret ?? lerConfig().sessionSecret });
  await app.register(formbody);

  app.decorateRequest('usuario', null);

  // Sessão em toda requisição (menos a API de parceiros, que se autentica por chave) e
  // guarda global da área de organizador: cobre qualquer /organizador/**, exista a rota ou não.
  app.addHook('onRequest', async (req, reply) => {
    if (req.url.startsWith('/api/partner')) return;
    req.usuario = await carregarUsuario(req, o.pool);
    if (ehAreaOrganizador(req.url)) return exigeOrganizador(req, reply);
  });

  app.get('/health', async () => ({ status: 'ok' }));

  registrarRotasContas(app, o.pool);
  registrarRotasVitrine(app, o.pool);
  registrarRotasOrganizador(app, o.pool);
  registrarRotasCompra(app, o.pool);
  registrarRotasCheckin(app, o.pool);
  // F04: resposta do gateway aplicada só a ingresso pendente; lotação nunca abaixo das ocupadas.
  registrarRespostaDoGateway();
  registrarValidacaoDeLotacao();
  // F05: API de parceiros (plugin encapsulado: chave no onRequest, erros de corpo → 422).
  await app.register(rotasParceiros, {
    prefix: '/api/partner',
    pool: o.pool,
    chave: o.partnerApiKey ?? lerConfig().partnerApiKey,
  });
  // F08: cancelamento do evento (R11).
  registrarRotasCancelamento(app, o.pool);
  // Features seguintes registram suas rotas aqui (ex.: registrarRotasEventos(app, o.pool)).

  return app;
}
