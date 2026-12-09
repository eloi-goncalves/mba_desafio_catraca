import { vagasDisponiveis } from '../compra/reserva.ts';
import type { Executor } from '../db.ts';
import { eventosPublicados } from '../eventos/repo.ts';
import type { Evento } from '../eventos/tipos.ts';

export interface EventoParceiro {
  id: string;
  name: string;
  startsAt: string;
  priceCents: number;
  availableSeats: number;
}

const FORMATO_SP = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
  timeZoneName: 'longOffset',
});

/** Instante → ISO 8601 no relógio de America/Sao_Paulo com offset, ex.: "2027-01-10T20:00:00-03:00". */
export function formatarStartsAt(d: Date): string {
  const p: Record<string, string> = {};
  for (const parte of FORMATO_SP.formatToParts(d)) p[parte.type] = parte.value;
  // timeZoneName vem como "GMT-03:00" (ou "GMT" quando o offset é zero).
  const offset = p.timeZoneName === 'GMT' ? '+00:00' : p.timeZoneName.replace('GMT', '');
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}${offset}`;
}

/** Evento no formato do contrato, nesta ordem de chaves. */
export function serializarEvento(e: Evento, vagas: number): EventoParceiro {
  return {
    id: e.id,
    name: e.name,
    startsAt: formatarStartsAt(e.startsAt),
    priceCents: e.priceCents,
    availableSeats: vagas,
  };
}

/** Eventos à venda (publicados e não cancelados, R02) com as vagas disponíveis de R05. */
export async function eventosParaParceiros(db: Executor): Promise<EventoParceiro[]> {
  const lista: EventoParceiro[] = [];
  for (const e of await eventosPublicados(db)) lista.push(serializarEvento(e, await vagasDisponiveis(db, e.id)));
  return lista;
}
