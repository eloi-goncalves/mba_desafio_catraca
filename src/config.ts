// Configuração lida do ambiente. Os padrões de desenvolvimento ficam no compose.yaml;
// aqui só há fallbacks para rodar testes e scripts locais.

export interface Config {
  port: number;
  databaseUrl: string;
  sessionSecret: string;
  partnerApiKey: string;
  /** Multiplicador dos atrasos do gateway simulado. Ausente = 1 (modo padrão); só os gates o definem. */
  gatewayDelayScale: number;
  /** Intervalo do worker do gateway em ms (padrão 100, máximo 250). */
  gatewayPollMs: number;
}

export function lerConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const port = Number(env.PORT ?? '8080');
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error(`PORT inválida: ${env.PORT}`);
  }
  const bruta = env.GATEWAY_DELAY_SCALE;
  const gatewayDelayScale = bruta === undefined ? 1 : Number(bruta);
  if ((bruta !== undefined && bruta.trim() === '') || !Number.isFinite(gatewayDelayScale) || gatewayDelayScale <= 0) {
    throw new Error(`GATEWAY_DELAY_SCALE inválida (número > 0): ${bruta}`);
  }
  const gatewayPollMs = Number(env.GATEWAY_POLL_MS ?? '100');
  if (!Number.isInteger(gatewayPollMs) || gatewayPollMs <= 0 || gatewayPollMs > 250) {
    throw new Error(`GATEWAY_POLL_MS inválido (1..250): ${env.GATEWAY_POLL_MS}`);
  }
  return {
    port,
    databaseUrl: env.DATABASE_URL ?? 'postgres://catraca:catraca@localhost:5432/catraca',
    sessionSecret: env.SESSION_SECRET ?? 'catraca-dev-session-secret-nao-e-segredo',
    partnerApiKey: env.PARTNER_API_KEY ?? 'catraca-parceiro-dev',
    gatewayDelayScale,
    gatewayPollMs,
  };
}
