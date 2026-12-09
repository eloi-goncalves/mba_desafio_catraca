import type { FastifyInstance } from 'fastify';
import { renderCompra } from '../compra/rotas.ts';
import type { Pool } from '../db.ts';
import { esc, formatarDataHora, formatarReais } from '../html.ts';
import { eventoPublicado, eventosPublicados } from './repo.ts';
import { naoEncontrado, pagina } from './views/paginas.ts';

/** Vitrine pública (R02): só eventos publicados; rascunho, cancelado e inexistente → 404. */
export function registrarRotasVitrine(app: FastifyInstance, pool: Pool): void {
  app.get('/', async (req, reply) => {
    const eventos = await eventosPublicados(pool);
    // Cada evento numa linha só (id e nome juntos), detalhes nas linhas seguintes.
    const itens = eventos
      .map((e) => `<li class="evento-vitrine" data-id="${e.id}"><a href="/eventos/${e.id}">${esc(e.name)}</a>
<span class="data">${esc(formatarDataHora(e.startsAt))}</span>
<span class="local">${esc(e.venue)}</span>
<span class="preco">${esc(formatarReais(e.priceCents))}</span>
</li>`)
      .join('\n');
    const lista = eventos.length ? `<ul>\n${itens}\n</ul>` : '<p>Nenhum evento à venda no momento.</p>';
    return pagina(req, reply, 200, 'Eventos à venda', `<h1>Eventos à venda</h1>\n${lista}`);
  });

  app.get<{ Params: { id: string } }>('/eventos/:id', async (req, reply) => {
    const e = await eventoPublicado(pool, req.params.id);
    if (!e) return naoEncontrado(req, reply);
    return pagina(req, reply, 200, e.name, `<h1>${esc(e.name)}</h1>
<dl class="evento">
<dt>Data</dt><dd>${esc(formatarDataHora(e.startsAt))}</dd>
<dt>Local</dt><dd>${esc(e.venue)}</dd>
<dt>Preço</dt><dd>${esc(formatarReais(e.priceCents))}</dd>
</dl>
<section id="compra">
${await renderCompra(pool, e.id)}
</section>`);
  });
}
