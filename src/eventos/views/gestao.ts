import { renderCancelamento } from '../../cancelamento/rotas.ts';
import { esc, formatarDataHora, formatarReais } from '../../html.ts';
import { rotuloEvento } from '../tipos.ts';
import { renderCheckin } from './_checkin.ts';
import { renderPainel } from './_painel.ts';
import type { GestaoContexto } from './contexto.ts';
import { renderErros, renderFormularioEvento, valoresDoEvento, type ValoresFormulario } from './formulario.ts';

export type { GestaoContexto } from './contexto.ts';

/**
 * Página de gestão do evento (R04). Estável: F06 e F07 só editam os parciais `_checkin` e `_painel`;
 * a F08 preenche `<section id="cancelamento">`.
 */
export async function renderGestao(
  ctx: GestaoContexto & { erros?: string[]; status?: number; valores?: ValoresFormulario },
): Promise<string> {
  const e = ctx.evento;
  const base = `/organizador/eventos/${e.id}`;
  const publicar =
    e.status === 'draft'
      ? `<form method="post" action="${esc(base)}/publicar"><button type="submit">Publicar</button></form>`
      : '';
  // Evento cancelado não oferece edição nem publicação (R11).
  const editar =
    e.status === 'cancelled'
      ? ''
      : `<h2>Editar</h2>
${renderFormularioEvento(`${base}/editar`, ctx.valores ?? valoresDoEvento(e), 'Salvar')}`;
  return `${renderErros(ctx.erros)}
<h1>${esc(e.name)}</h1>
<dl class="evento">
<dt>Data</dt><dd>${esc(formatarDataHora(e.startsAt))}</dd>
<dt>Local</dt><dd>${esc(e.venue)}</dd>
<dt>Lotação</dt><dd>${e.capacity}</dd>
<dt>Preço</dt><dd>${esc(formatarReais(e.priceCents))}</dd>
<dt>Status</dt><dd data-status="${e.status}">${rotuloEvento(e.status)}</dd>
</dl>
${editar}
${publicar}
<section id="cancelamento">${renderCancelamento(ctx)}</section>
<section id="checkin">${await renderCheckin(ctx)}</section>
<section id="painel">${await renderPainel(ctx)}</section>`;
}
