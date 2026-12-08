import type { Executor, PoolClient } from '../db.ts';
import { CartaoInvalido, decidirResposta, escalaDoAmbiente, validarCartao, type Resultado } from './regras.ts';

export { CartaoInvalido, validarCartao, type Resultado } from './regras.ts';

export type Callback = (ticketId: string, resultado: Resultado, tx: PoolClient) => Promise<void>;

const callbacks: Callback[] = [];

/**
 * Registra um callback chamado pelo worker, na transação que marca a solicitação como
 * processada, uma única vez por solicitação. Devolve uma função que remove o registro.
 */
export function aoResponder(fn: Callback): () => void {
  callbacks.push(fn);
  return () => {
    const i = callbacks.indexOf(fn);
    if (i >= 0) callbacks.splice(i, 1);
  };
}

export function callbacksRegistrados(): readonly Callback[] {
  return callbacks;
}

/**
 * Grava a solicitação na transação de quem chama (só o final do cartão) com o resultado já
 * decidido e `respond_at` sorteado; retorna sem esperar. Cartão inválido: `CartaoInvalido`, nada gravado.
 */
export async function solicitarPagamento(
  ticketId: string,
  cartao: string,
  tx: Executor,
  escala: number = escalaDoAmbiente(),
): Promise<void> {
  if (!validarCartao(cartao)) throw new CartaoInvalido();
  const { resultado, atrasoMs } = decidirResposta(cartao, escala);
  await tx.query(
    `INSERT INTO payment_requests (ticket_id, last4, outcome, respond_at)
     VALUES ($1, $2, $3, clock_timestamp() + make_interval(secs => $4::double precision))`,
    [ticketId, cartao.slice(-4), resultado, atrasoMs / 1000],
  );
}
