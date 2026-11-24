# DiffPrompt

> DiffPrompt automates prompt engineering by generating LLM prompts from git diffs, tracking context-response pairs, and applying AI suggestions directly to code — eliminating manual context copying.

DiffPrompt is a local-first VSCode extension (with a reusable `diffprompt-core` library) that:

- **Generates structured LLM prompts** from your current git diff, including file context and diff summaries.
- **Runs prompts against local LLMs** (Ollama or llama.cpp) — no external APIs, no cloud services.
- **Tracks prompt/response pairs** in a local SQLite database, linked to git hashes, file paths, and timestamps.
- **Applies AI suggestions back to code** with inline diff preview and validation.
- **Compares prompts semantically** to detect behavioral changes between versions.
- **Exports/imports history** for sharing or CI validation.

---

## Features

| Feature | Description |
|---|---|
| Auto-generate prompts | Parses staged/unstaged/HEAD git diffs and builds a structured prompt with file context |
| One-click apply | Parses the AI response, validates it, previews the diff, and applies via `WorkspaceEdit` |
| Prompt/response tracking | SQLite-backed store linked to git hash, file path, timestamp, and metadata |
| Semantic diff | Character-level diff via `diff-match-patch` with a similarity score and significance flag |
| Local-first LLM | Ollama and llama.cpp backends over HTTP; no external APIs |
| VSCode UI | Status bar indicator, command palette, quick-pick history, inline diff preview |
| Configurable | Model, system prompt, storage path, backend, tokens, temperature, context lines |
| Export/Import | JSON export/import of prompt/response pairs |

## Prerequisites

- VSCode 1.85+
- Node.js 18+ (for building from source)
- Git (for diff parsing)
- (Optional) [Ollama](https://ollama.ai) running locally, or a llama.cpp server, for LLM inference

## Installation

### From source

```bash
git clone <repo-url>
cd diffprompt
npm install
npm run compile
```

Then press `F5` in VSCode to launch an Extension Development Host, or package and install the `.vsix`:

```bash
npm run package
npx @vscode/vsce package --target linux-x64
code --install-extension diffprompt-linux-x64-0.1.0.vsix
```

### From a packaged `.vsix`

```bash
code --install-extension diffprompt-linux-x64-0.1.0.vsix
```

## Usage

Open the command palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and search for **DiffPrompt**:

| Command | Description |
|---|---|
| **DiffPrompt: Generate Prompt from Diff** | Parse the current git diff (staged → unstaged → HEAD), extract file context, and open a markdown document with the structured prompt. The entry is stored as pending in the tracker. |
| **DiffPrompt: Run Prompt via LLM** | Generate the prompt, send it to the configured local LLM, store the prompt/response pair, and show the response. |
| **DiffPrompt: Apply Suggestion** | Paste/select an AI suggestion, validate it, preview the diff, and apply it to the current file. |
| **DiffPrompt: Show Prompt History** | Quick-pick menu of stored prompt/response pairs; selecting one shows the full entry. |
| **DiffPrompt: Export Prompt History** | Export all stored pairs to a JSON file. |
| **DiffPrompt: Import Prompt History** | Import pairs from a JSON file. |
| **DiffPrompt: Semantic Diff for Prompts** | Compare two prompts and see insertions/deletions, similarity score, and significance. |
| **DiffPrompt: Hello World** | Verify the extension is active. |

### Typical workflow

1. Make a change in a git repository (staged or unstaged).
2. Run **DiffPrompt: Generate Prompt from Diff** — review the generated prompt in the preview document.
3. Run **DiffPrompt: Run Prompt via LLM** — the prompt is sent to your local Ollama/llama.cpp server and the response is stored.
4. Run **DiffPrompt: Apply Suggestion** — paste the AI suggestion (or use the one from history), review the inline diff preview, and confirm to apply it.
5. Use **Show Prompt History** to browse past pairs, or **Export** them for sharing/CI.

### Example: generating a prompt programmatically

```js
const {
  parseGitDiff,
  extractFileContext,
  generateStructuredPrompt,
} = require('diffprompt-core'); // or import from './src/diffprompt-core'

const rawDiff = 'diff --git a/src/app.ts b/src/app.ts\n...';
const gitDiff = parseGitDiff(rawDiff);
const fileContents = extractFileContext(gitDiff, '/path/to/workspace');
const prompt = generateStructuredPrompt(rawDiff, fileContents, {
  systemPrompt: 'You are a helpful coding assistant.',
  includeFileContext: true,
  maxContextLines: 50,
});
console.log(prompt.systemPrompt);
console.log(prompt.userPrompt);
```

### Example: calling a local LLM

```js
const { createOllamaClient } = require('diffprompt-core');

const client = createOllamaClient({
  baseUrl: 'http://localhost:11434',
  model: 'llama3',
  maxTokens: 2048,
  temperature: 0.7,
});

const response = await client.generate(prompt.prompt, prompt.systemPrompt);
console.log(response.text, response.latency, 'ms');
```

### Example: tracking prompt/response pairs

```js
const { PromptTracker } = require('diffprompt-core');

const tracker = new PromptTracker({ dbPath: './diffprompt.db' });
tracker.initialize();

const stored = tracker.store(prompt, responseText, gitHash, filePath, model, { backend: 'ollama' });
tracker.updateResponse(stored.id, responseText, model);

const history = tracker.search('app.ts');
const exported = tracker.exportAll();
tracker.close();
```

## Configuration

Settings are under the `diffprompt` namespace (VSCode settings or `settings.json`):

| Setting | Type | Default | Description |
|---|---|---|---|
| `diffprompt.model` | string | `llama3` | Model name passed to the LLM backend |
| `diffprompt.systemPrompt` | string | *(default assistant prompt)* | System prompt override for LLM requests |
| `diffprompt.storagePath` | string | *(empty)* | Custom SQLite database path. Empty = VSCode global storage. Relative paths resolve against global storage. |
| `diffprompt.ollamaUrl` | string | `http://localhost:11434` | Ollama base URL |
| `diffprompt.backend` | `'ollama' \| 'llama-cpp'` | `ollama` | LLM backend to use |
| `diffprompt.llamaCppUrl` | string | `http://localhost:8080` | llama.cpp server base URL |
| `diffprompt.maxTokens` | number | `2048` | Max tokens to generate (1–32768) |
| `diffprompt.temperature` | number | `0.7` | Sampling temperature (0–2) |
| `diffprompt.includeFileContext` | boolean | `true` | Include file content context in prompts |
| `diffprompt.maxContextLines` | number | `50` | Max context lines per change hunk (0–500) |

Example `settings.json`:

```json
{
  "diffprompt.model": "mistral",
  "diffprompt.backend": "ollama",
  "diffprompt.ollamaUrl": "http://localhost:11434",
  "diffprompt.systemPrompt": "You are a senior TypeScript engineer. Review the diff and suggest minimal, safe improvements.",
  "diffprompt.maxTokens": 4096,
  "diffprompt.temperature": 0.3,
  "diffprompt.includeFileContext": true,
  "diffprompt.maxContextLines": 80
}
```

Configuration is validated on activation and on change; issues are surfaced as warnings.

## Architecture

```
src/
├── extension.ts            # VSCode entry point: commands, status bar, wiring
├── config.ts               # Typed config resolution + validation
├── diffprompt-core/        # Reusable core library (no VSCode dependency)
│   ├── gitDiffParser.ts    # Parses raw git diffs into structured GitDiff
│   ├── promptGenerator.ts  # File context extraction + structured prompt building
│   ├── semanticDiff.ts     # diff-match-patch based semantic comparison
│   ├── llmClient.ts        # Ollama / llama.cpp HTTP client (streaming, retries)
│   ├── promptTracker.ts    # SQLite-backed prompt/response store
│   ├── applySuggestion.ts  # Suggestion parsing, validation, application
│   └── index.ts            # Public API exports
├── ui/
│   ├── statusBar.ts        # Status bar indicator
│   ├── historyQuickPick.ts # Quick-pick history browser
│   └── diffView.ts         # Inline diff preview + confirm
└── __tests__/              # Jest unit tests (+ mocks/vscode.ts)
```

The core library is intentionally decoupled from VSCode: it operates on raw strings, file paths, and HTTP endpoints, so it can be reused in CLIs, scripts, or other tools.

## Development

```bash
npm run compile        # type-check + esbuild bundle
npm run watch          # watch mode
npm run package        # production (minified) build
npm run build:core     # build the standalone diffprompt-core package
npm test               # Jest unit tests (217+ tests)
npm run test:integration  # end-to-end pipeline test (temp git repo + mock LLM)
npm run lint           # ESLint
```

## CLI

DiffPrompt ships a CLI that wraps the core package:

```bash
npm run build:core
node bin/diffprompt.js help
```

See [docs/CLI.md](docs/CLI.md) for the full command reference.

## Third-party integrations

The core logic is exported as a standalone package (`diffprompt-core`) with no VSCode dependency. See [docs/INTEGRATION.md](docs/INTEGRATION.md) for library usage examples and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the architecture overview.

### Testing

- **Unit tests** (`npm test`) — git diff parsing, prompt generation, semantic diff, tracker, LLM client, apply-suggestion logic. The `vscode` module is mocked via `src/__tests__/mocks/vscode.ts`.
- **Integration test** (`npm run test:integration`) — creates a temp git repo with a real unstaged change, parses the diff, extracts context, generates a prompt, serves a mock Ollama `/api/generate` over HTTP, runs the real `LlmClient` against it, parses/validates/applies the suggestion, and stores the pair in an in-memory tracker. Cleans up after itself.
- **Smoke test** (`scripts/smoke-test.js`) — launches a fresh VSCode instance via `@vscode/test-electron` and asserts the extension activates and all 8 commands register.

### Packaging

```bash
npm run package
npx @vscode/vsce package --target linux-x64
```

The `.vsix` is intentionally not committed to git.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Extension doesn't activate | Run `npm run compile` and confirm `out/extension.js` exists. Check the Extension Host output for errors. |
| "No git diff found" | DiffPrompt reads staged (`git diff --cached`), then unstaged (`git diff`), then `git diff HEAD`. Make sure the workspace is a git repo with changes. |
| Ollama connection errors | Verify Ollama is running (`ollama serve`) and `diffprompt.ollamaUrl` points at it. Check `diffprompt.backend` is `ollama`. |
| llama.cpp errors | Set `diffprompt.backend` to `llama-cpp` and `diffprompt.llamaCppUrl` to your server URL. |
| "Model not found" | Pull the model in Ollama (`ollama pull <model>`) or check the model name in `diffprompt.model`. |
| SQLite errors / storage issues | Check `diffprompt.storagePath` is writable. Relative paths resolve against the VSCode global storage directory. |
| Suggestion fails validation | The AI response must contain a parseable edit block; re-run the prompt or paste a well-formed suggestion. |
| TypeScript errors | Run `npx tsc --noEmit` for the full error list. |
| Native module (better-sqlite3) issues | Rebuild for the target runtime: `npx @electron/rebuild` or `npm rebuild better-sqlite3 --runtime=electron --target=<electron-version>`. |

## License

MIT
