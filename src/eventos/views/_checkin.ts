import { esc } from '../../html.ts';
import type { GestaoContexto } from './contexto.ts';

/** Parcial de check-in da página de gestão (F06): formulário e, após um envio, a mensagem de R10. */
export async function renderCheckin(ctx: GestaoContexto): Promise<string> {
  const resultado = ctx.mensagemCheckin ? `<p class="checkin-resultado">${esc(ctx.mensagemCheckin)}</p>` : '';
  return `<h2>Check-in</h2>
<form method="post" action="/organizador/eventos/${esc(ctx.evento.id)}/checkin"><label>Código do ingresso <input name="codigo" required></label><button type="submit">Registrar entrada</button></form>
${resultado}`;
}
