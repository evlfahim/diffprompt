#!/usr/bin/env node
/**
 * Build the diffprompt-core package.
 *
 * Compiles src/diffprompt-core (TypeScript) into diffprompt-core/dist with
 * declarations, using tsc. better-sqlite3 is left external (peer dependency).
 */
const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'diffprompt-core', 'dist');

// Clean output
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

// Compile with tsc using the core-specific tsconfig
execSync('npx tsc -p diffprompt-core/tsconfig.json', { cwd: ROOT, stdio: 'inherit' });

console.log('diffprompt-core built ->', path.relative(ROOT, OUT));
