import { lerConfig } from '../config.ts';

export type Resultado = 'approved' | 'declined';

export class CartaoInvalido extends Error {
  readonly codigo = 'cartao_invalido';
  constructor() {
    super('cartao_invalido');
    this.name = 'CartaoInvalido';
  }
}

/** Cartão válido: string com exatamente 16 dígitos. */
export function validarCartao(numero: unknown): numero is string {
  return typeof numero === 'string' && /^[0-9]{16}$/.test(numero);
}

// Lista do gateway no modo padrão (imutável). Faixas do enunciado: 2–5 s e 30–40 s;
// o sorteio fica em 2,0–3,5 s e 30,0–37,0 s para sobrar folga ao worker e ao polling.
const RAPIDO = { minMs: 2000, maxMs: 3500 };
const LENTO = { minMs: 30000, maxMs: 37000 };
const TABELA: Record<string, { resultado: Resultado; faixa: { minMs: number; maxMs: number } }> = {
  '0001': { resultado: 'approved', faixa: RAPIDO },
  '0002': { resultado: 'declined', faixa: RAPIDO },
  '0003': { resultado: 'approved', faixa: LENTO },
  '0004': { resultado: 'declined', faixa: LENTO },
};
const OUTRO_FINAL = { resultado: 'declined' as Resultado, faixa: RAPIDO };

/** Resultado e atraso (ms, já multiplicado pela escala) decididos pelo final do cartão. */
export function decidirResposta(
  cartao: string,
  escala: number,
  aleatorio: () => number = Math.random,
): { resultado: Resultado; atrasoMs: number } {
  const { resultado, faixa } = TABELA[cartao.slice(-4)] ?? OUTRO_FINAL;
  const base = faixa.minMs + aleatorio() * (faixa.maxMs - faixa.minMs);
  return { resultado, atrasoMs: Math.round(base * escala) };
}

/** `GATEWAY_DELAY_SCALE` do ambiente (ausente = 1, modo padrão; inválida = erro). */
export function escalaDoAmbiente(env: NodeJS.ProcessEnv = process.env): number {
  return lerConfig(env).gatewayDelayScale;
}
