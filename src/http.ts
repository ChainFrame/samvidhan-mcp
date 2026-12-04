#!/usr/bin/env node
// HTTP entrypoint — the "ready" half. Serves the SAME tools over the Streamable HTTP transport
// (stateless: a fresh server + transport per request), so a hosted deployment is a thin add over
// the stdio default. Run with: PORT=8787 node dist/http.js
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { registerTools } from './tools.js';
import { VERSION } from './version.js';
import { API_BASE } from './client.js';

const PORT = Number(process.env.PORT ?? 8787);
const MCP_PATH = '/mcp';

function readBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve(undefined);
      try {
        resolve(JSON.parse(raw));
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

const httpServer = createServer(async (req: IncomingMessage, res: ServerResponse) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  if (url.pathname === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ status: 'ok', apiBase: API_BASE }));
    return;
  }
  if (url.pathname !== MCP_PATH) {
    res.writeHead(404).end('Not found');
    return;
  }
  // Stateless: a new server + transport per request. No session persistence, so this scales flat.
  const server = new McpServer({ name: 'samvidhan', version: VERSION });
  registerTools(server);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on('close', () => {
    transport.close();
    server.close();
  });
  try {
    await server.connect(transport);
    const body = req.method === 'POST' ? await readBody(req) : undefined;
    await transport.handleRequest(req, res, body);
  } catch (e) {
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32603, message: e instanceof Error ? e.message : String(e) }, id: null }));
  }
});

httpServer.listen(PORT, () => {
  console.error(`samvidhan-mcp ready (http) on :${PORT}${MCP_PATH} → ${API_BASE}`);
});
