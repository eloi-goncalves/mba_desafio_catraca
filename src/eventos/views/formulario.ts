import { esc } from '../../html.ts';
import type { Evento } from '../tipos.ts';
import { formatarInicioLocal } from '../validacao.ts';

/** Valores exibidos nos cinco campos do formulário de evento. */
export type ValoresFormulario = Record<'nome' | 'inicio' | 'local' | 'lotacao' | 'preco', string>;

export const FORMULARIO_VAZIO: ValoresFormulario = { nome: '', inicio: '', local: '', lotacao: '', preco: '' };

export function valoresDoEvento(e: Evento): ValoresFormulario {
  const reais = Math.floor(e.priceCents / 100);
  const centavos = String(e.priceCents % 100).padStart(2, '0');
  return {
    nome: e.name,
    inicio: formatarInicioLocal(e.startsAt),
    local: e.venue,
    lotacao: String(e.capacity),
    preco: `${reais},${centavos}`,
  };
}

export function valoresDoCorpo(corpo: Record<string, unknown>): ValoresFormulario {
  const t = (n: string) => (typeof corpo[n] === 'string' ? (corpo[n] as string) : '');
  return { nome: t('nome'), inicio: t('inicio'), local: t('local'), lotacao: t('lotacao'), preco: t('preco') };
}

export function renderErros(erros: string[] | undefined): string {
  if (!erros || erros.length === 0) return '';
  return `<ul class="erros">${erros.map((e) => `<li class="erro">${esc(e)}</li>`).join('')}</ul>`;
}

export function renderFormularioEvento(action: string, v: ValoresFormulario, botao: string): string {
  return `<form method="post" action="${esc(action)}">
<label>Nome <input name="nome" value="${esc(v.nome)}" required></label>
<label>Início (horário de Brasília) <input name="inicio" type="datetime-local" value="${esc(v.inicio)}" required></label>
<label>Local <input name="local" value="${esc(v.local)}" required></label>
<label>Lotação <input name="lotacao" type="number" min="1" step="1" value="${esc(v.lotacao)}" required></label>
<label>Preço (R$) <input name="preco" inputmode="decimal" value="${esc(v.preco)}" required></label>
<button type="submit">${esc(botao)}</button>
</form>`;
}
