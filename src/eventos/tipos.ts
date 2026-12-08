export type StatusEvento = 'draft' | 'published' | 'cancelled';

export interface Evento {
  id: string;
  organizerId: string;
  name: string;
  startsAt: Date;
  venue: string;
  capacity: number;
  priceCents: number;
  status: StatusEvento;
  createdAt: Date;
}

export interface DadosEvento {
  name: string;
  startsAt: Date;
  venue: string;
  capacity: number;
  priceCents: number;
}

const ROTULOS = { draft: 'rascunho', published: 'publicado', cancelled: 'cancelado' } as const;

export function rotuloEvento(s: StatusEvento): 'rascunho' | 'publicado' | 'cancelado' {
  return ROTULOS[s];
}
