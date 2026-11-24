# Third-party integrations

DiffPrompt exposes its core logic as a standalone package (`diffprompt-core`) and a CLI. This document covers how to integrate it into other tools.

## Using `diffprompt-core` as a library

### Install

```bash
npm install diffprompt-core better-sqlite3
```

### Example: CI prompt generation

```js
const core = require('diffprompt-core');
const { execSync } = require('child_process');

const rawDiff = execSync('git diff', { encoding: 'utf-8' });
const gitDiff = core.parseGitDiff(rawDiff);
const fileContents = core.extractFileContext(gitDiff, process.cwd());
const generated = core.generateStructuredPrompt(rawDiff, fileContents, {
  systemPrompt: 'You are a helpful coding assistant.',
  maxContextLines: 50,
});

console.log(generated.prompt);
```

### Example: local LLM call

```js
const core = require('diffprompt-core');

const client = core.createOllamaClient({
  baseUrl: 'http://localhost:11434',
  model: 'llama3',
  maxTokens: 2048,
  temperature: 0.7,
});

const response = await client.generate(prompt, systemPrompt);
console.log(response.text);
```

### Example: tracking pairs

```js
const core = require('diffprompt-core');

const tracker = new core.PromptTracker({ dbPath: './history.db' });
tracker.initialize();
const stored = tracker.store(generated, response.text, gitHash, filePath, response.model);
console.log(stored.id);
tracker.close();
```

### Example: applying suggestions

```js
const core = require('diffprompt-core');

const parsed = core.parseSuggestion(response.text, 'src/app.ts');
const validation = core.validateSuggestion(parsed);
if (!validation.valid) {
  console.error(validation.errors);
  process.exit(1);
}
const updated = core.applySuggestionToContents(fileContents, parsed);
// write updated files to disk
```

## Using the CLI

See [CLI.md](./CLI.md). The CLI is a thin wrapper around the core and is suitable for CI pipelines and shell scripts.

## Using the VSCode extension

The extension is a thin UI shell over the same core. See the main [README](../README.md) for installation and usage.

## Design notes for integrators

- `diffprompt-core` has **no VSCode dependency** — it runs in any Node.js 18+ environment.
- `better-sqlite3` is a peer dependency; install it alongside the core.
- All functions are pure except filesystem reads (`extractFileContext`, `readWorkspaceFile`) and SQLite (`PromptTracker`).
- The core is bundled as CommonJS; TypeScript declarations are included.
