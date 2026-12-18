import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const child = spawn(process.execPath, ['dist/server/index.js'], {
  cwd: root,
  stdio: 'inherit',
  env: {
    ...process.env,
    IMMICH_MOCK: '1',
    DATA_DIR: 'data-demo',
    HOST: '127.0.0.1',
    PORT: process.env.PORT ?? '4827',
  },
});

child.on('exit', (code) => process.exit(code ?? 0));
