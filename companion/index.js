#!/usr/bin/env node
/**
 * Wingman MCP companion — mcpServers JSON → stdio spawn → HTTP JSON-RPC proxy.
 * Phone connects to http://LAN_IP:3847/mcp with Authorization: Bearer <token>
 */
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';

const PORT = Number(process.env.WINGMAN_COMPANION_PORT ?? 3847);
const configPath = process.argv.includes('--config')
  ? process.argv[process.argv.indexOf('--config') + 1]
  : process.env.WINGMAN_MCP_CONFIG ?? 'mcpServers.example.json';

const token = process.env.WINGMAN_PAIRING_TOKEN ?? randomBytes(16).toString('hex');

/** @type {Record<string, { command: string; args?: string[]; env?: Record<string,string>; autoStart?: boolean; proc?: import('node:child_process').ChildProcessWithoutNullStreams; buffer: string; pending: Map<number, { resolve: Function; reject: Function }>; nextId: number }>} */
const servers = {};

function loadConfig() {
  const raw = readFileSync(configPath, 'utf8');
  const parsed = JSON.parse(raw);
  return parsed.mcpServers ?? parsed;
}

function lanIp() {
  const nets = networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] ?? []) {
      if (net.family === 'IPv4' && !net.internal) return net.address;
    }
  }
  return '127.0.0.1';
}

function ensureServer(name, cfg) {
  if (servers[name]?.proc) return servers[name];
  const entry = {
    command: cfg.command,
    args: cfg.args ?? [],
    env: { ...process.env, ...(cfg.env ?? {}) },
    autoStart: cfg.autoStart ?? false,
    proc: undefined,
    buffer: '',
    pending: new Map(),
    nextId: 1,
  };
  servers[name] = entry;
  return entry;
}

function startStdio(name) {
  const entry = servers[name];
  if (!entry || entry.proc) return;
  const proc = spawn(entry.command, entry.args, {
    env: entry.env,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  entry.proc = proc;
  proc.stdout.on('data', (chunk) => {
    entry.buffer += chunk.toString();
    let idx;
    while ((idx = entry.buffer.indexOf('\n')) >= 0) {
      const line = entry.buffer.slice(0, idx).trim();
      entry.buffer = entry.buffer.slice(idx + 1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line);
        if (msg.id != null && entry.pending.has(msg.id)) {
          const p = entry.pending.get(msg.id);
          entry.pending.delete(msg.id);
          p.resolve(msg);
        }
      } catch {
        /* ignore non-json */
      }
    }
  });
  proc.stderr.on('data', (d) => process.stderr.write(`[${name}] ${d}`));
  proc.on('exit', () => {
    entry.proc = undefined;
  });
}

function rpc(name, body) {
  const entry = servers[name];
  if (!entry) throw new Error(`Unknown MCP server: ${name}`);
  if (!entry.proc) startStdio(name);
  if (!entry.proc?.stdin) throw new Error(`MCP server ${name} failed to start`);
  const id = body.id ?? entry.nextId++;
  const payload = { ...body, jsonrpc: '2.0', id };
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      entry.pending.delete(id);
      reject(new Error('MCP stdio timeout'));
    }, 60_000);
    entry.pending.set(id, {
      resolve: (msg) => {
        clearTimeout(timer);
        resolve(msg);
      },
      reject: (e) => {
        clearTimeout(timer);
        reject(e);
      },
    });
    entry.proc.stdin.write(`${JSON.stringify(payload)}\n`);
  });
}

const cfg = loadConfig();
for (const [name, s] of Object.entries(cfg)) {
  if (s.command) {
    const e = ensureServer(name, s);
    if (e.autoStart) startStdio(name);
  }
}

const server = createServer(async (req, res) => {
  if (req.method !== 'POST') {
    res.writeHead(405);
    res.end('POST only');
    return;
  }
  const auth = req.headers.authorization ?? '';
  if (auth !== `Bearer ${token}`) {
    res.writeHead(401);
    res.end('Unauthorized');
    return;
  }
  const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`);
  const serverName = url.searchParams.get('server') ?? Object.keys(servers)[0];
  if (!serverName || !servers[serverName]) {
    res.writeHead(400);
    res.end('Missing ?server=name');
    return;
  }
  let body = '';
  for await (const chunk of req) body += chunk;
  try {
    const reqJson = JSON.parse(body);
    const msg = await rpc(serverName, reqJson);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(msg));
  } catch (e) {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ jsonrpc: '2.0', error: { message: String(e.message ?? e) }, id: null }));
  }
});

server.listen(PORT, '0.0.0.0', () => {
  const ip = lanIp();
  console.log('\nWingman MCP companion');
  console.log('─────────────────────');
  console.log(`Config:  ${configPath}`);
  console.log(`URL:     http://${ip}:${PORT}/mcp?server=<name>`);
  console.log(`Token:   ${token}`);
  console.log(`Servers: ${Object.keys(servers).join(', ') || '(none)'}`);
  console.log('\nAdd this URL in Wingman → MCP with the token as Bearer auth.\n');
});
