import { construirApp } from './app.ts';
import { lerConfig } from './config.ts';
import { criarPool } from './db.ts';
import { iniciarGateway } from './gateway/worker.ts';
import { migrar } from './migrar.ts';
import { seed } from './seed.ts';

// Entrypoint: migrar → seed → app → worker do gateway (F03) → escutar.
// /health só responde depois disso, então `up.sh --wait` só retorna com a seed carregada.
const config = lerConfig();
const pool = criarPool(config.databaseUrl);

const aplicadas = await migrar(pool);
console.log(`migrações aplicadas: ${aplicadas.length ? aplicadas.join(', ') : 'nenhuma pendente'}`);
await seed(pool);
console.log('seed ok');

const app = await construirApp({ pool, sessionSecret: config.sessionSecret, logger: true });
// F03: worker do gateway simulado (log de início com modo e escala); parado no encerramento.
const gateway = iniciarGateway({ pool, log: app.log, escala: config.gatewayDelayScale, intervaloMs: config.gatewayPollMs });
await app.listen({ host: '0.0.0.0', port: config.port });

let encerrando = false;
async function encerrar(sinal: string): Promise<void> {
  if (encerrando) return;
  encerrando = true;
  app.log.info(`${sinal} recebido, encerrando`);
  await app.close();
  await gateway.parar();
  await pool.end();
  process.exit(0);
}
process.on('SIGTERM', () => void encerrar('SIGTERM'));
process.on('SIGINT', () => void encerrar('SIGINT'));
