import type { FastifyInstance, FastifyRequest } from 'fastify';
import { exigeParticipante } from '../contas/guardas.ts';
import type { Usuario } from '../contas/tipos.ts';
import type { Executor, Pool } from '../db.ts';
import { esc } from '../html.ts';
import { naoEncontrado, pagina } from '../eventos/views/paginas.ts';
import { ingressosDoUsuario, reservarIngresso, vagasDisponiveis } from './reserva.ts';
import { ErroCompra, rotuloIngresso } from './tipos.ts';

const ESGOTADO = '<p class="esgotado">Ingressos esgotados</p>';

/** Conteúdo da seção `#compra` do detalhe do evento: vagas + formulário, ou "Ingressos esgotados" (R07). */
export async function renderCompra(db: Executor, eventId: string): Promise<string> {
  const vagas = await vagasDisponiveis(db, eventId);
  if (vagas <= 0) return ESGOTADO;
  return `<p class="vagas">Vagas disponíveis: <span data-vagas>${vagas}</span></p>
<form method="post" action="/eventos/${esc(eventId)}/comprar">
<label>Cartão (16 dígitos) <input name="cartao" inputmode="numeric" autocomplete="cc-number" required></label>
<button type="submit">Comprar</button>
</form>`;
}

function cartaoDe(req: FastifyRequest): string {
  const b = req.body as Record<string, unknown> | undefined;
  const c = b && typeof b === 'object' ? b.cartao : undefined;
  return typeof c === 'string' ? c : '';
}

export function registrarRotasCompra(app: FastifyInstance, pool: Pool): void {
  const opts = { preHandler: exigeParticipante };

  app.post<{ Params: { id: string } }>('/eventos/:id/comprar', opts, async (req, reply) => {
    const u = req.usuario as Usuario;
    try {
      await reservarIngresso(pool, req.params.id, { userId: u.id, email: u.email }, cartaoDe(req));
    } catch (erro) {
      if (!(erro instanceof ErroCompra)) throw erro;
      const voltar = `<p><a href="/eventos/${esc(req.params.id)}">Voltar para o evento</a></p>`;
      if (erro.codigo === 'cartao_invalido') {
        return pagina(req, reply, 422, 'Compra',
          `<h1>Não foi possível comprar</h1>\n<p class="erro">Cartão inválido: informe os 16 dígitos</p>\n${voltar}`);
      }
      if (erro.codigo === 'evento_indisponivel') return naoEncontrado(req, reply);
      return pagina(req, reply, 409, 'Compra', `<h1>Não foi possível comprar</h1>\n${ESGOTADO}\n${voltar}`);
    }
    return reply.redirect('/meus-ingressos', 303);
  });

  app.get('/meus-ingressos', opts, async (req, reply) => {
    const ingressos = await ingressosDoUsuario(pool, (req.usuario as Usuario).id);
    // Uma linha de HTML por ingresso (evento, rótulo do status e código), do mais antigo ao mais novo.
    const linhas = ingressos
      .map((t) => `<tr class="ingresso" data-evento="${esc(t.eventId)}" data-status="${t.status}"><td class="evento">${esc(t.eventName)}</td><td class="status">${rotuloIngresso(t.status)}</td><td class="codigo">${esc(t.code)}</td></tr>`)
      .join('\n');
    const corpo = ingressos.length
      ? `<table>\n<thead><tr><th>Evento</th><th>Status</th><th>Código</th></tr></thead>\n<tbody>\n${linhas}\n</tbody>\n</table>`
      : '<p>Você ainda não comprou ingressos.</p>';
    return pagina(req, reply, 200, 'Meus ingressos', `<h1>Meus ingressos</h1>\n${corpo}`);
  });
}
