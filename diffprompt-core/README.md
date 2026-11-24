# diffprompt-core

Core library for **DiffPrompt** — git diff parsing, prompt generation, semantic diff, local LLM client, and prompt/response tracking. It is intentionally free of any VSCode dependency so it can be used from Node.js, CLIs, or third-party integrations.

## Install

```bash
npm install diffprompt-core
# peer dependency:
npm install better-sqlite3
```

Or build from source:

```bash
npm run build:core   # compiles src/diffprompt-core -> diffprompt-core/dist
```

## Quick start

```js
const core = require('diffprompt-core');

// 1. Parse a git diff
const gitDiff = core.parseGitDiff(rawDiff);

// 2. Extract file context from a workspace
const fileContents = core.extractFileContext(gitDiff, workspaceRoot);

// 3. Generate a structured prompt
const generated = core.generateStructuredPrompt(rawDiff, fileContents, {
  systemPrompt: 'You are a helpful coding assistant.',
  includeFileContext: true,
  maxContextLines: 50,
});

// 4. Call a local LLM (Ollama or llama.cpp)
const client = core.createOllamaClient({ baseUrl: 'http://localhost:11434', model: 'llama3' });
const response = await client.generate(generated.prompt, generated.systemPrompt);

// 5. Parse + validate the suggestion
const parsed = core.parseSuggestion(response.text, 'src/app.ts');
const validation = core.validateSuggestion(parsed);
if (validation.valid) {
  const updated = core.applySuggestionToContents(fileContents, parsed);
}

// 6. Track the pair
const tracker = new core.PromptTracker({ dbPath: './diffprompt.db' });
tracker.initialize();
tracker.store(generated, response.text, gitHash, 'src/app.ts', response.model);
tracker.close();
```

## API reference

### Git diff parser
- `parseGitDiff(rawDiff): GitDiff` — parse a unified diff into structured files/hunks/lines.
- `extractFileDiff(rawDiff, filePath): DiffFile | null` — extract a single file's diff.
- `getDiffSummary(gitDiff): string` — human-readable summary (`path: +a -d (n hunks)`).

### Prompt generator
- `generatePrompt(rawDiff, config?, commitMessage?, fileContents?): GeneratedPrompt`
- `generateStructuredPrompt(rawDiff, fileContents?, config?, commitMessage?): GeneratedPrompt`
- `generatePromptFromWorkspace(rawDiff, workspaceRoot, config?, commitMessage?): GeneratedPrompt`
- `generateMinimalPrompt(rawDiff): GeneratedPrompt`
- `generateDetailedPrompt(rawDiff, commitMessage?, fileContents?): GeneratedPrompt`
- `extractFileContext(gitDiff, workspaceRoot): FileContentMap`
- `readWorkspaceFile(workspaceRoot, filePath): string`

### Semantic diff
- `computeSemanticDiff(oldText, newText, threshold?): SemanticDiffResult`
- `describeSemanticDiff(oldPrompt, newPrompt, threshold?): string`
- `computeEditDistance(a, b): number`

### LLM client
- `new LlmClient(config?)` / `createLlmClient(options?)`
- `createOllamaClient(options?)` / `createLlamaCppClient(options?)`
- `client.generate(prompt, systemPrompt?, signal?): Promise<LlmResponse>`
- `client.generateStream(prompt, systemPrompt?, signal?): AsyncGenerator<LlmStreamChunk>`
- `client.isAvailable(): Promise<boolean>`
- `client.listModels(): Promise<string[]>`
- `client.updateConfig(partial)` / `client.getConfig()` / `client.getBackend()`
- `LlmError` with `code` (`CONNECTION_REFUSED`, `TIMEOUT`, `INVALID_RESPONSE`, `MODEL_NOT_FOUND`, `RATE_LIMITED`, `SERVER_ERROR`, `UNKNOWN`) and `retryable`.

### Prompt tracker
- `new PromptTracker({ dbPath?, inMemory? })` / `createTracker(config?)`
- `initialize()`, `store(prompt, response, gitHash, filePath, model, metadata?)`, `storePending(prompt, gitHash, filePath, metadata?)`, `updateResponse(id, response, model)`
- `getById(id)`, `getAll()`, `getByGitHash(hash)`, `getByFilePath(path)`, `getByModel(model)`, `getByDateRange(start, end)`, `search(keyword)`, `count()`, `countByGitHash(hash)`
- `delete(id)`, `clear()`, `exportAll()`, `importAll(entries)`, `close()`

### Apply suggestion
- `parseSuggestion(response, defaultPath?): ParsedSuggestion`
- `validateSuggestion(parsed, { existingFiles? }?): ValidationResult`
- `applyEditToContent(content, edit): string`
- `applySuggestionToContents(contents, parsed): Record<string, string>`

## Notes

- `better-sqlite3` is a **peer dependency** — install it alongside `diffprompt-core`.
- All functions are pure except `extractFileContext` / `readWorkspaceFile` (filesystem reads) and `PromptTracker` (SQLite).
- No VSCode dependency; safe to use in Node.js 18+.
