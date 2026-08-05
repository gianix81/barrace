// Avvia web (Vite :5173) e server (Express :8787) insieme, senza dipendenze.
import { spawn } from 'node:child_process';

const procs = [
  { name: 'server', color: '\x1b[35m', cmd: 'npm', args: ['run', 'dev', '-w', 'apps/server'] },
  { name: 'web', color: '\x1b[36m', cmd: 'npm', args: ['run', 'dev', '-w', 'apps/web'] },
];

const children = [];

for (const p of procs) {
  const child = spawn([p.cmd, ...p.args].join(' '), { shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
  children.push(child);
  const prefix = `${p.color}[${p.name}]\x1b[0m `;
  const pipe = (stream, out) => {
    let buf = '';
    stream.on('data', (d) => {
      buf += d.toString();
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() ?? '';
      for (const line of lines) if (line.trim()) out.write(prefix + line + '\n');
    });
  };
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on('exit', (code) => {
    if (code !== 0 && code !== null) {
      process.stdout.write(`${prefix}uscito con codice ${code}\n`);
    }
  });
}

const shutdown = () => {
  for (const c of children) c.kill();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
