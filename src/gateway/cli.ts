// Ferramenta de diagnóstico do gateway simulado (roda dentro do container do app):
//   node src/gateway/cli.ts solicitar <cartao> [--nao-esperar]
//   node src/gateway/cli.ts consultar <ticketId>
// Grava solicitações com solicitarPagamento e só observa: quem entrega a resposta é o worker do app.
// Exit: 0 ok · 1 ticket inexistente · 2 cartao_invalido · 3 tempo esgotado · 64 uso incorreto.
import { comTransacao, criarPool, type Pool } from '../db.ts';
import { novoId } from '../ids.ts';
import { solicitarPagamento } from './gateway.ts';
import { validarCartao } from './regras.ts';

interface Estado {
  ticketId: string;
  final: string;
  resultado: string | null;
  atrasoMs: number | null;
  processado: boolean;
}

async function consultar(pool: Pool, ticketId: string): Promise<Estado | null> {
  const { rows } = await pool.query<{ last4: string; outcome: string; processado: boolean; atraso_ms: number | null }>(
    `SELECT last4, outcome, processed_at IS NOT NULL AS processado,
            round(extract(epoch FROM processed_at - requested_at) * 1000)::int AS atraso_ms
     FROM payment_requests WHERE ticket_id = $1 ORDER BY id DESC LIMIT 1`,
    [ticketId],
  );
  const r = rows[0];
  if (!r) return null;
  // O resultado só é exposto depois da entrega, como num gateway real.
  return {
    ticketId,
    final: r.last4,
    resultado: r.processado ? r.outcome : null,
    atrasoMs: r.processado ? r.atraso_ms : null,
    processado: r.processado,
  };
}

async function executar(pool: Pool, args: string[]): Promise<number> {
  const [comando, alvo, opcao] = args;
  if (comando === 'consultar' && alvo) {
    const estado = await consultar(pool, alvo);
    if (!estado) {
      console.error('ticket_inexistente');
      return 1;
    }
    console.log(JSON.stringify(estado));
    return 0;
  }
  if (comando === 'solicitar' && alvo !== undefined && (opcao === undefined || opcao === '--nao-esperar')) {
    if (!validarCartao(alvo)) {
      console.error('cartao_invalido');
      return 2;
    }
    const ticketId = novoId('tkt_diag');
    await comTransacao(pool, (tx) => solicitarPagamento(ticketId, alvo, tx));
    let estado = await consultar(pool, ticketId);
    if (opcao !== '--nao-esperar') {
      const limite = Date.now() + 60_000;
      while (estado && !estado.processado && Date.now() < limite) {
        await new Promise((r) => setTimeout(r, 100));
        estado = await consultar(pool, ticketId);
      }
    }
    console.log(JSON.stringify(estado));
    return estado?.processado || opcao === '--nao-esperar' ? 0 : 3;
  }
  console.error('uso: cli.ts solicitar <cartao> [--nao-esperar] | consultar <ticketId>');
  return 64;
}

const pool = criarPool();
try {
  process.exitCode = await executar(pool, process.argv.slice(2));
} finally {
  await pool.end();
}
