#!/usr/bin/env node
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { createBible } from './bible.js';
import { openDatabase } from './db.js';
import { createServer } from './server.js';

const bible = createBible(openDatabase());
serveStdio(() => createServer(bible), { onerror: (error) => console.error(error) });
