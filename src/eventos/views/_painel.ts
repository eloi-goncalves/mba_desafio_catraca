import { formatarReais } from '../../html.ts';
import { painelDoEvento } from '../../painel/painel.ts';
import type { GestaoContexto } from './contexto.ts';

/** Parcial do painel da página de gestão (R12). Só chega aqui o dono do evento. */
export async function renderPainel(ctx: GestaoContexto): Promise<string> {
  const p = await painelDoEvento(ctx.db, ctx.evento.id);
  return `<h2>Painel</h2>
<dl class="painel">
<dt>Confirmados</dt><dd data-painel="confirmados">${p.confirmados}</dd>
<dt>Pendentes</dt><dd data-painel="pendentes">${p.pendentes}</dd>
<dt>Check-ins</dt><dd data-painel="checkins">${p.checkins}</dd>
<dt>Vagas disponíveis</dt><dd data-painel="vagas">${p.vagasDisponiveis}</dd>
<dt>Receita</dt><dd data-painel="receita">${formatarReais(p.receitaCents)}</dd>
<dt>Estornados</dt><dd data-painel="estornados">${p.estornados}</dd>
</dl>`;
}
