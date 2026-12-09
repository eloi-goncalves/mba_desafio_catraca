import type { Executor } from '../../src/db.ts';

/**
 * Resposta tardia determinística: adia a entrega da resposta do gateway de um ingresso (o resultado
 * decidido pelo final do cartão não muda). Assim o teste cancela com o ingresso ainda pendente sem
 * depender do relógio; depois `liberarResposta` faz o worker real entregar a resposta.
 */
export async function segurarResposta(db: Executor, ticketId: string): Promise<void> {
  const { rowCount } = await db.query(
    "UPDATE payment_requests SET respond_at = clock_timestamp() + interval '1 hour' WHERE ticket_id = $1 AND processed_at IS NULL",
    [ticketId],
  );
  if (rowCount !== 1) throw new Error(`resposta do gateway já entregue para ${ticketId}`);
}

export async function liberarResposta(db: Executor, ticketId: string): Promise<void> {
  await db.query('UPDATE payment_requests SET respond_at = clock_timestamp() WHERE ticket_id = $1', [ticketId]);
}

export async function respostaEntregue(db: Executor, ticketId: string): Promise<boolean> {
  const { rows } = await db.query('SELECT processed_at FROM payment_requests WHERE ticket_id = $1', [ticketId]);
  return rows[0]?.processed_at != null;
}
