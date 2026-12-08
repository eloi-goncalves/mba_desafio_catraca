// Configuração lida do ambiente. Os padrões de desenvolvimento ficam no compose.yaml;
// aqui só há fallbacks para rodar testes e scripts locais.

export interface Config {
  port: number;
  databaseUrl: string;
  sessionSecret: string;
  partnerApiKey: string;
}

export function lerConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const port = Number(env.PORT ?? '8080');
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error(`PORT inválida: ${env.PORT}`);
  }
  return {
    port,
    databaseUrl: env.DATABASE_URL ?? 'postgres://catraca:catraca@localhost:5432/catraca',
    sessionSecret: env.SESSION_SECRET ?? 'catraca-dev-session-secret-nao-e-segredo',
    partnerApiKey: env.PARTNER_API_KEY ?? 'catraca-parceiro-dev',
  };
}
