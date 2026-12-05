#!/usr/bin/env node
// Prepare a standalone CloudBase CLI project, without copying credentials.
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const env = process.argv[2];
if (!env || !/^[a-z0-9-]+$/.test(env)) {
  console.error('Usage: node cloudbase/stage-public-comments.mjs ENV_ID');
  process.exit(1);
}
const root = mkdtempSync(join(tmpdir(), 'gitblog-public-comments-'));
const name = 'gitblog-comments-public';
const src = fileURLToPath(new URL('./functions/gitblog-comments/', import.meta.url));
const dest = join(root, 'functions', name);
mkdirSync(dest, { recursive: true });
for (const file of ['index.js', 'pv-handlers.js', 'github-handlers.js', 'package.json', 'package-lock.json']) {
  copyFileSync(join(src, file), join(dest, file));
}
const config = {
  envId: env,
  functionRoot: './functions',
  functions: [{ name, handler: 'index.publicMain', runtime: 'Nodejs18.15', timeout: 15,
    memorySize: 256, installDependency: true, envVariables: { COMMENT_MODERATION: '0' } }],
};
writeFileSync(join(root, 'cloudbaserc.json'), JSON.stringify(config, null, 2) + '\n');
process.stdout.write(root + '\n');
