// npm run dev: starts the backend, frontend and admin together. Ctrl+C stops all of them.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { connect } from 'node:net';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const envFile = join(root, 'backend/.env');
const fromFile = (key) => (existsSync(envFile) ? new RegExp(`^${key}=["']?([^"'\\s#]*)`, 'm').exec(readFileSync(envFile, 'utf8'))?.[1] : undefined);
const setting = (key) => process.env[key] ?? fromFile(key);
const backendPort = Number(setting('PORT')) || 4000;

const apps = [
  { name: 'backend', dir: 'backend', script: 'dev', port: backendPort, color: 36, env: {} },
  // The workers send messages and run imports. They run inside the backend when RUN_WORKERS_IN_API=true.
  ...(['true', '1'].includes(setting('RUN_WORKERS_IN_API')) ? [] : [{ name: 'worker', dir: 'backend', script: 'dev:worker', color: 33, env: {} }]),
  // PORT belongs to the backend only: the two websites have their own ports in their package.json.
  { name: 'frontend', dir: 'frontend', script: 'dev', port: 3000, color: 32, env: { PORT: '' } },
  { name: 'admin', dir: 'admin', script: 'dev', port: 3001, color: 35, env: { PORT: '' } },
];

const inUse = (port, host) => new Promise((done) => {
  const s = connect({ port, host });
  s.once('connect', () => { s.destroy(); done(true); });
  s.once('error', () => done(false));
});

const problems = [];
if (!existsSync(envFile) && !process.env.MONGODB_URI) problems.push('backend/.env is missing. Copy backend/.env.example to backend/.env and fill it in.');
if (apps.some((a) => !existsSync(join(root, a.dir, 'node_modules')))) problems.push('Packages are not installed yet. Run this first: npm run install:all');
for (const a of apps) {
  if (a.port && ((await inUse(a.port, '127.0.0.1')) || (await inUse(a.port, '::1')))) problems.push(`Port ${a.port} (${a.name}) is already in use. Stop the ${a.name} running in another terminal first (Ctrl+C there).`);
}
if (problems.length) {
  console.error(`\nCannot start:\n${problems.map((p) => `  - ${p}`).join('\n')}\n`);
  process.exit(1);
}

console.log(`\n  Main app   http://localhost:3000\n  Admin      http://localhost:3001\n  Backend    http://localhost:${backendPort}\n\n  Press Ctrl+C to stop everything.\n`);

let stopping = false;
const running = new Set();
const width = Math.max(...apps.map((a) => a.name.length));
for (const a of apps) {
  const child = spawn('npm', ['run', '--silent', a.script], { cwd: join(root, a.dir), env: { FORCE_COLOR: '1', ...process.env, ...a.env }, stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' });
  running.add(child);
  const label = `\x1b[${a.color}m${a.name.padEnd(width)} |\x1b[0m `;
  for (const stream of [child.stdout, child.stderr]) createInterface({ input: stream }).on('line', (line) => console.log(label + line));
  child.on('error', (err) => console.error(`${label}could not start: ${err.message}`));
  child.on('close', (code) => {
    running.delete(child);
    if (!stopping) console.error(`${label}\x1b[31mstopped (code ${code}). The others keep running. Press Ctrl+C, then npm run dev, to start again.\x1b[0m`);
    if (!running.size) process.exit(stopping ? 0 : 1);
  });
}

const stop = (signal) => {
  if (stopping) return;
  stopping = true;
  console.log('\nStopping everything…');
  // Ctrl+C already reaches every app through the terminal; other ways of stopping are passed on here.
  if (signal !== 'SIGINT') running.forEach((c) => c.kill('SIGTERM'));
  setTimeout(() => running.forEach((c) => c.kill('SIGTERM')), 5000).unref();
  setTimeout(() => process.exit(0), 10_000).unref();
};
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => stop(signal));
