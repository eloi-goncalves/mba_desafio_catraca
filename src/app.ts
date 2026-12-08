import cookie from '@fastify/cookie';
import formbody from '@fastify/formbody';
import Fastify, { type FastifyInstance } from 'fastify';
import { lerConfig } from './config.ts';
import type { Pool } from './db.ts';
import { layout } from './html.ts';
import { ehAreaOrganizador, exigeOrganizador } from './contas/guardas.ts';
import { registrarRotasContas } from './contas/rotas.ts';
import { carregarUsuario } from './contas/sessao.ts';

export interface OpcoesApp {
  pool: Pool;
  sessionSecret?: string;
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

  // Página inicial provisória (a F02 a transforma na vitrine).
  app.get('/', async (req, reply) =>
    reply.type('text/html; charset=utf-8').send(
      layout({ titulo: 'Início', usuario: req.usuario, corpo: '<h1>Catraca</h1><p>Ingressos para eventos pequenos.</p>' }),
    ),
  );

  registrarRotasContas(app, o.pool);
  // Features seguintes registram suas rotas aqui (ex.: registrarRotasEventos(app, o.pool)).

  return app;
}
