import type { FastifyInstance } from 'fastify';
import { exigeOrganizador } from '../contas/guardas.ts';
import type { Usuario } from '../contas/tipos.ts';
import type { Pool } from '../db.ts';
import { esc } from '../html.ts';
import type { Evento } from '../eventos/tipos.ts';
import { naoEncontrado, pagina } from '../eventos/views/paginas.ts';
import { cancelarEvento } from './cancelamento.ts';

/** Conteúdo da seção `#cancelamento` da gestão: botão (publicado), aviso (cancelado) ou vazio (rascunho). */
export function renderCancelamento(ctx: { evento: Evento }): string {
  const e = ctx.evento;
  if (e.status === 'cancelled') return '<p class="evento-cancelado">Evento cancelado</p>';
  if (e.status !== 'published') return '';
  return `<form method="post" action="/organizador/eventos/${esc(e.id)}/cancelar"><button type="submit">Cancelar evento</button></form>`;
}

/** `POST /organizador/eventos/:id/cancelar` (R11, R13): dono + publicado → 303; senão 409; não dono → 404. */
export function registrarRotasCancelamento(app: FastifyInstance, pool: Pool): void {
  app.post<{ Params: { id: string } }>(
    '/organizador/eventos/:id/cancelar',
    { preHandler: exigeOrganizador },
    async (req, reply) => {
      const r = await cancelarEvento(pool, req.params.id, (req.usuario as Usuario).id);
      if (r === 'nao_encontrado') return naoEncontrado(req, reply);
      if (r === 'nao_publicado') {
        return pagina(req, reply, 409, 'Cancelar evento',
          `<h1>Não foi possível cancelar</h1><p class="erro">Só evento publicado pode ser cancelado</p>
<p><a href="/organizador/eventos/${esc(req.params.id)}">Voltar para o evento</a></p>`);
      }
      return reply.redirect(`/organizador/eventos/${req.params.id}`, 303);
    },
  );
}
