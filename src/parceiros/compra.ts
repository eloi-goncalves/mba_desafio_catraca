import { validarCartao } from '../gateway/gateway.ts';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface CorpoCompra {
  buyerEmail: string;
  cardNumber: string;
}

/** Corpo da compra: objeto com `buyerEmail` (e-mail) e `cardNumber` (string de 16 dígitos); senão null. */
export function validarCorpoCompra(corpo: unknown): CorpoCompra | null {
  if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) return null;
  const { buyerEmail, cardNumber } = corpo as Record<string, unknown>;
  if (typeof buyerEmail !== 'string' || !EMAIL.test(buyerEmail)) return null;
  if (typeof cardNumber !== 'string' || !validarCartao(cardNumber)) return null;
  return { buyerEmail, cardNumber };
}

/** Texto do corpo → valor JSON; JSON malformado ou vazio → undefined. */
export function lerJson(texto: unknown): unknown {
  if (typeof texto !== 'string' || texto.trim() === '') return undefined;
  try {
    return JSON.parse(texto);
  } catch {
    return undefined;
  }
}
