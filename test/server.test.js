import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import readline from 'node:readline';
import { test } from 'node:test';

test('answers a real MCP client over stdio', async () => {
  const child = spawn(process.execPath, [path.join(import.meta.dirname, '../src/index.js')], { stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = readline.createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  let id = 0;
  const call = async (method, params) => {
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params })}\n`);
    return JSON.parse((await lines.next()).value);
  };
  try {
    const hello = await call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
    assert.equal(hello.result.serverInfo.name, 'open-bible-mcp');
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
    const { tools } = (await call('tools/list', {})).result;
    assert.equal(tools.length, 9);
    for (const t of tools) assert.equal(t.annotations.readOnlyHint, true);
    const run = async (name, args) => (await call('tools/call', { name, arguments: args })).result;
    assert.match((await run('read_passage', { reference: 'John 11:35' })).content[0].text, /Jesus wept/); // defaults apply
    assert.match((await run('search_bible', { query: 'living water', scope: 'John' })).content[0].text, /John 4:10/);
    assert.match((await run('list_translations', {})).content[0].text, /CC BY 4\.0/);
    const bad = await run('read_passage', { reference: 'Nowhere 1:1' });
    assert.equal(bad.isError, true);
    assert.match(bad.content[0].text, /Unknown book/);
  } finally {
    child.kill();
  }
});
