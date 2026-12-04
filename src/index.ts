#!/usr/bin/env node
// stdio entrypoint — the default. Run by an MCP client (Claude Desktop/Code) as a subprocess;
// JSON-RPC flows over stdin/stdout, so logs must go to stderr.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { registerTools } from './tools.js';
import { API_BASE } from './client.js';
import { VERSION } from './version.js';

const server = new McpServer({ name: 'samvidhan', version: VERSION });
registerTools(server);

const transport = new StdioServerTransport();
await server.connect(transport);
console.error(`samvidhan-mcp ready (stdio) → ${API_BASE}`);
