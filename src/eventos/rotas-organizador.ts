import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { exigeOrganizador } from '../contas/guardas.ts';
import type { Usuario } from '../contas/tipos.ts';
import type { Pool } from '../db.ts';
import { esc } from '../html.ts';
import { EVENTO_CANCELADO, editarEvento } from './edicao.ts';
import { criarEvento, eventoDoOrganizador, eventosDoOrganizador, publicarEvento } from './repo.ts';
import { rotuloEvento } from './tipos.ts';
import { validarFormularioEvento } from './validacao.ts';
import { FORMULARIO_VAZIO, renderErros, renderFormularioEvento, valoresDoCorpo, type ValoresFormulario } from './views/formulario.ts';
import { renderGestao } from './views/gestao.ts';
import { naoEncontrado, pagina } from './views/paginas.ts';

type ComId = { Params: { id: string } };

function corpoDe(req: FastifyRequest): Record<string, unknown> {
  const b = req.body;
  return b && typeof b === 'object' ? (b as Record<string, unknown>) : {};
}

function paginaNovo(valores: ValoresFormulario, erros?: string[]): string {
  return `<h1>Novo evento</h1>
${renderErros(erros)}
${renderFormularioEvento('/organizador/eventos/novo', valores, 'Criar rascunho')}
<p><a href="/organizador/eventos">Voltar para Meus eventos</a></p>`;
}

/** 409 para edição ou publicação de evento cancelado (R11), sem efeito. */
function paginaCancelado(req: FastifyRequest, reply: FastifyReply, id: string): FastifyReply {
  return pagina(req, reply, 409, 'Evento cancelado',
    `<h1>Não foi possível alterar</h1><p class="erro">${EVENTO_CANCELADO}</p>
<p><a href="/organizador/eventos/${esc(id)}">Voltar para o evento</a></p>`);
}

/**
 * Área do organizador (R04, R13). A guarda global de /organizador/** já barra visitante e participante;
 * o preHandler repete a guarda por rota. Todo acesso a evento é filtrado pelo organizador da sessão.
 */
export function registrarRotasOrganizador(app: FastifyInstance, pool: Pool): void {
  const opts = { preHandler: exigeOrganizador };
  const dono = (req: FastifyRequest): Usuario => req.usuario as Usuario;

  app.get('/organizador/eventos', opts, async (req, reply) => {
    const eventos = await eventosDoOrganizador(pool, dono(req).id);
    const itens = eventos
      .map((e) => `<li class="evento" data-id="${e.id}"><a href="/organizador/eventos/${e.id}">${esc(e.name)}</a> — ${rotuloEvento(e.status)}</li>`)
      .join('\n');
    const lista = eventos.length ? `<ul>\n${itens}\n</ul>` : '<p>Você ainda não criou eventos.</p>';
    return pagina(req, reply, 200, 'Meus eventos',
      `<h1>Meus eventos</h1>\n<p><a href="/organizador/eventos/novo">Novo evento</a></p>\n${lista}`);
  });

  app.get('/organizador/eventos/novo', opts, async (req, reply) =>
    pagina(req, reply, 200, 'Novo evento', paginaNovo(FORMULARIO_VAZIO)));

  app.post('/organizador/eventos/novo', opts, async (req, reply) => {
    const corpo = corpoDe(req);
    const { dados, erros } = validarFormularioEvento(corpo);
    if (!dados) return pagina(req, reply, 422, 'Novo evento', paginaNovo(valoresDoCorpo(corpo), erros));
    const evento = await criarEvento(pool, dono(req).id, dados);
    return reply.redirect(`/organizador/eventos/${evento.id}`, 303);
  });

  app.get<ComId>('/organizador/eventos/:id', opts, async (req, reply) => {
    const evento = await eventoDoOrganizador(pool, req.params.id, dono(req).id);
    if (!evento) return naoEncontrado(req, reply);
    return pagina(req, reply, 200, evento.name, await renderGestao({ evento, db: pool, usuario: dono(req) }));
  });

  app.post<ComId>('/organizador/eventos/:id/editar', opts, async (req, reply) => {
    // Posse antes da validação: não dono recebe 404 mesmo com dados inválidos.
    const evento = await eventoDoOrganizador(pool, req.params.id, dono(req).id);
    if (!evento) return naoEncontrado(req, reply);
    const corpo = corpoDe(req);
    if (evento.status === 'cancelled') return paginaCancelado(req, reply, evento.id);
    const { dados, erros } = validarFormularioEvento(corpo);
    const r = dados ? await editarEvento(pool, evento.id, dono(req).id, dados) : ({ ok: false, status: 422, erros } as const);
    if (r.ok) return reply.redirect(`/organizador/eventos/${evento.id}`, 303);
    if (r.status === 404) return naoEncontrado(req, reply);
    const html = await renderGestao({ evento, db: pool, usuario: dono(req), erros: r.erros, valores: valoresDoCorpo(corpo) });
    return pagina(req, reply, r.status, evento.name, html);
  });

  app.post<ComId>('/organizador/eventos/:id/publicar', opts, async (req, reply) => {
    const r = await publicarEvento(pool, req.params.id, dono(req).id);
    if (r === 'nao_encontrado') return naoEncontrado(req, reply);
    if (r === 'conflito') {
      const evento = await eventoDoOrganizador(pool, req.params.id, dono(req).id);
      if (evento?.status === 'cancelled') return paginaCancelado(req, reply, evento.id);
      return pagina(req, reply, 409, 'Publicar evento',
        `<h1>Não foi possível publicar</h1><p class="erro">Só evento em rascunho pode ser publicado</p>
<p><a href="/organizador/eventos/${esc(req.params.id)}">Voltar para o evento</a></p>`);
    }
    return reply.redirect(`/organizador/eventos/${req.params.id}`, 303);
  });
}
