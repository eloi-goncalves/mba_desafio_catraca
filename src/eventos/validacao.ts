import type { DadosEvento } from './tipos.ts';

export const MSG = {
  nome: 'Informe o nome',
  local: 'Informe o local',
  inicioInvalido: 'Data de início inválida',
  inicioPassado: 'A data de início precisa estar no futuro',
  lotacao: 'Lotação deve ser um número inteiro maior ou igual a 1',
  preco: 'Preço deve ser maior que zero',
} as const;

const FUSO = 'America/Sao_Paulo';
const LOTACAO_MAX = 100000;

/** "100" → 10000, "100,00" → 10000, "100.5" → 10050; ilegível → null. Sem ponto flutuante. */
export function converterPreco(texto: string): number | null {
  const m = /^(\d{1,7})(?:[.,](\d{1,2}))?$/.exec(texto.trim());
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
}

const PARTES_FUSO = new Intl.DateTimeFormat('en-US', {
  timeZone: FUSO,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function partesEmSaoPaulo(d: Date): Record<string, number> {
  return Object.fromEntries(
    PARTES_FUSO.formatToParts(d).filter((p) => p.type !== 'literal').map((p) => [p.type, Number(p.value)]),
  );
}

/** Diferença (ms) entre o relógio de São Paulo e o UTC no instante `d` (hoje, −3 h). */
function offsetSaoPaulo(d: Date): number {
  const p = partesEmSaoPaulo(d);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(d.getTime() / 1000) * 1000;
}

/** "2027-01-10T20:00" (datetime-local) em America/Sao_Paulo → instante UTC; inválido → null. */
export function converterInicio(texto: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(texto.trim());
  if (!m) return null;
  const [ano, mes, dia, hora, min, seg] = m.slice(1).map((x) => Number(x ?? 0));
  const comoUtc = Date.UTC(ano, mes - 1, dia, hora, min, seg);
  const conf = new Date(comoUtc);
  if (conf.getUTCFullYear() !== ano || conf.getUTCMonth() !== mes - 1 || conf.getUTCDate() !== dia || hora > 23 || min > 59 || seg > 59) {
    return null;
  }
  // Primeiro palpite com o offset do instante aproximado; refaz uma vez para cruzar mudanças de offset.
  let instante = comoUtc - offsetSaoPaulo(new Date(comoUtc));
  instante = comoUtc - offsetSaoPaulo(new Date(instante));
  return new Date(instante);
}

/** Instante → "AAAA-MM-DDTHH:MM" no relógio de São Paulo (valor de um input datetime-local). */
export function formatarInicioLocal(d: Date): string {
  const p = partesEmSaoPaulo(d);
  const z = (n: number, t = 2) => String(n).padStart(t, '0');
  return `${z(p.year, 4)}-${z(p.month)}-${z(p.day)}T${z(p.hour)}:${z(p.minute)}`;
}

function texto(campos: Record<string, unknown>, nome: string): string {
  const v = campos[nome];
  return typeof v === 'string' ? v : '';
}

/** R01, ao criar e ao editar: todos os campos obrigatórios; início no futuro; lotação ≥ 1; preço > 0. */
export function validarFormularioEvento(
  campos: Record<string, unknown>,
  agora: Date = new Date(),
): { dados?: DadosEvento; erros: string[] } {
  const erros: string[] = [];
  const name = texto(campos, 'nome').trim();
  const venue = texto(campos, 'local').trim();
  if (!name) erros.push(MSG.nome);
  if (!venue) erros.push(MSG.local);

  const startsAt = converterInicio(texto(campos, 'inicio'));
  if (!startsAt) erros.push(MSG.inicioInvalido);
  else if (startsAt.getTime() <= agora.getTime()) erros.push(MSG.inicioPassado);

  const lotacao = texto(campos, 'lotacao').trim();
  const capacity = /^\d+$/.test(lotacao) ? Number(lotacao) : NaN;
  if (!(capacity >= 1 && capacity <= LOTACAO_MAX)) erros.push(MSG.lotacao);

  const priceCents = converterPreco(texto(campos, 'preco'));
  if (priceCents === null || priceCents <= 0) erros.push(MSG.preco);

  if (erros.length > 0) return { erros };
  return { dados: { name, venue, startsAt: startsAt!, capacity, priceCents: priceCents! }, erros };
}
