import { buildApp } from './app';
import { env } from './env';

async function main(): Promise<void> {
  const app = await buildApp();

  try {
    await app.listen({ port: env.port, host: env.host });
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }

  if (env.mock) {
    app.log.warn(`Running in MOCK mode (${env.mockReason ?? 'synthetic data'}) — no Immich server needed.`);
  } else {
    app.log.info(`Reading from Immich at ${env.immichUrl}`);
  }
  app.log.info(`Recap API ready on http://${env.host === '0.0.0.0' ? 'localhost' : env.host}:${env.port}`);
}

void main();
