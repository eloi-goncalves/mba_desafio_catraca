export type StatusIngresso = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded';

export interface Ingresso {
  id: string;
  eventId: string;
  userId: string | null;
  buyerEmail: string;
  code: string;
  status: StatusIngresso;
  priceCents: number;
  checkedIn: boolean;
  createdAt: Date;
}

export type CodigoErroCompra = 'cartao_invalido' | 'evento_indisponivel' | 'esgotado';

export class ErroCompra extends Error {
  readonly codigo: CodigoErroCompra;
  constructor(codigo: CodigoErroCompra) {
    super(codigo);
    this.name = 'ErroCompra';
    this.codigo = codigo;
  }
}

const ROTULOS: Record<StatusIngresso, string> = {
  pending: 'pendente',
  confirmed: 'confirmado',
  declined: 'recusado',
  cancelled: 'cancelado',
  refunded: 'estornado',
};

/** Rótulo do status na interface. */
export function rotuloIngresso(s: StatusIngresso): string {
  return ROTULOS[s];
}
