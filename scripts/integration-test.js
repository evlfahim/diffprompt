#!/usr/bin/env node
/**
 * DiffPrompt integration test.
 *
 * Simulates the full pipeline:
 *   1. Create a temp git repo with a committed file and an unstaged change.
 *   2. Run `git diff` and parse it.
 *   3. Extract file context and generate a structured prompt.
 *   4. Call a mock local LLM (HTTP server mimicking Ollama /api/generate).
 *   5. Parse + validate the AI suggestion and apply it to the file.
 *   6. Store the prompt/response pair in the SQLite tracker and verify.
 *
 * Exits non-zero on any failure. Cleans up all temp files.
 */
const { execSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const esbuild = require('esbuild');

const ROOT = path.join(__dirname, '..');

function assert(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
  console.log(`ok: ${msg}`);
}

async function main() {
  // ── 1. Temp workspace + git repo ──────────────────────────────────────────
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'diffprompt-it-'));
  console.log(`temp workspace: ${tmp}`);
  try {
    execSync('git init -q && git config user.email it@example.com && git config user.name "IT"', { cwd: tmp });
    const filePath = path.join(tmp, 'src', 'app.ts');
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, 'export function greet(name: string) {\n  return "hello " + name;\n}\n');
    execSync('git add -A && git commit -q -m "initial"', { cwd: tmp });
    const gitHash = execSync('git rev-parse HEAD', { cwd: tmp }).toString().trim();

    // Make an unstaged change
    fs.writeFileSync(filePath, 'export function greet(name: string) {\n  return "hello, " + name + "!";\n}\n');
    const rawDiff = execSync('git diff', { cwd: tmp }).toString();
    assert(rawDiff.includes('src/app.ts'), 'git diff produced output for src/app.ts');

    // ── 2. Bundle core and load it ───────────────────────────────────────────
    const bundlePath = path.join(ROOT, '.integration-core.cjs');
    esbuild.buildSync({
      entryPoints: [path.join(ROOT, 'src', 'diffprompt-core', 'index.ts')],
      bundle: true,
      platform: 'node',
      format: 'cjs',
      outfile: bundlePath,
      external: ['better-sqlite3'],
      logLevel: 'silent',
    });
    const core = require(bundlePath);

    // ── 3. Parse diff + generate prompt ──────────────────────────────────────
    const gitDiff = core.parseGitDiff(rawDiff);
    assert(gitDiff.files.length === 1, 'parsed exactly one changed file');
    assert(gitDiff.files[0].newPath === 'src/app.ts', 'parsed file path is src/app.ts');

    const fileContents = core.extractFileContext(gitDiff, tmp);
    assert(fileContents['src/app.ts'] && fileContents['src/app.ts'].includes('hello,'), 'file context extracted from workspace');

    const generated = core.generateStructuredPrompt(rawDiff, fileContents, {
      systemPrompt: 'You are a helpful coding assistant.',
      includeFileContext: true,
      maxContextLines: 20,
    });
    assert(generated.prompt.includes('Git Diff Analysis Request'), 'structured prompt contains diff section');
    assert(generated.prompt.includes('hello,'), 'structured prompt includes file context');

    // ── 4. Mock LLM server (Ollama-compatible) ───────────────────────────────
    const newContent = 'export function greet(name: string) {\n  return "hi, " + name + "!";\n}\n';
    const llmResponseText = `FILE: src/app.ts\n\`\`\`ts\n${newContent}\`\`\``;
    const server = http.createServer((req, res) => {
      if (req.method === 'POST' && req.url === '/api/generate') {
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
          const parsed = JSON.parse(body);
          assert(typeof parsed.prompt === 'string' && parsed.prompt.length > 0, 'LLM request contained a prompt');
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ response: llmResponseText, model: 'mock-model', prompt_eval_count: 10, eval_count: 20 }));
        });
      } else {
        res.writeHead(404); res.end();
      }
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;

    try {
      const client = core.createOllamaClient({ baseUrl: `http://127.0.0.1:${port}`, model: 'mock-model', timeout: 10000, maxRetries: 0 });
      const llmResponse = await client.generate(generated.prompt, generated.systemPrompt);
      assert(llmResponse.text.includes('FILE: src/app.ts'), 'mock LLM returned a suggestion');

      // ── 5. Parse, validate, apply suggestion ────────────────────────────────
      const parsed = core.parseSuggestion(llmResponse.text, 'src/app.ts');
      assert(parsed.edits.length === 1, 'suggestion parsed into one edit');
      assert(parsed.edits[0].path === 'src/app.ts', 'edit targets src/app.ts');

      const validation = core.validateSuggestion(parsed, { existingFiles: ['src/app.ts'] });
      assert(validation.valid, `suggestion validates (errors: ${validation.errors.join('; ')})`);

      const updated = core.applySuggestionToContents({ 'src/app.ts': fileContents['src/app.ts'] }, parsed);
      assert(updated['src/app.ts'].trim() === newContent.trim(), 'applied suggestion produces expected file content');

      // ── 6. Tracker: store prompt/response pair ──────────────────────────────
      const tracker = core.createTracker({ inMemory: true });
      const stored = tracker.store(generated, llmResponse.text, gitHash, 'src/app.ts', 'mock-model', { integration: true });
      assert(stored.id && stored.gitHash === gitHash, 'prompt/response pair stored with git hash');
      const byHash = tracker.getByGitHash(gitHash);
      assert(byHash.length === 1 && byHash[0].response === llmResponse.text, 'tracker returns stored pair by git hash');
      tracker.close();

      console.log('\nIntegration test PASSED');
    } finally {
      server.close();
    }
  } finally {
    try { fs.unlinkSync(bundlePath); } catch {}
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
