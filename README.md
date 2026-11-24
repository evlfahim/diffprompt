# DiffPrompt

> Generate LLM prompts from your git diff, run them against a local model, and apply the AI's suggestions back to your code — no more copy-pasting context into a chat window.

DiffPrompt is a local-first VSCode extension (plus a reusable `diffprompt-core` library and CLI) that automates the prompt-engineering loop for coding agents.

## Why DiffPrompt?

| | DiffPrompt | PromptDiff | llm-git-commit | promptctl |
|---|---|---|---|---|
| Generates prompts from git diffs | ✅ | ❌ (compares existing prompts) | ❌ (commit messages only) | ❌ |
| Applies AI suggestions back to code | ✅ (inline diff preview) | ❌ | ❌ | ❌ |
| Tracks prompt/response pairs linked to git hashes | ✅ | ❌ | ❌ | ❌ |
| Semantic diff for prompts | ✅ | ❌ | ❌ | ❌ |
| Local-first (Ollama/llama.cpp, no external APIs) | ✅ | ❌ | ❌ | ❌ |

## Features

- **Auto-generate structured prompts** from staged/unstaged/HEAD git diffs, with file context and diff summaries.
- **One-click apply**: parse the AI response, validate it, preview the diff inline, and apply via `WorkspaceEdit`.
- **Prompt/response tracking** in a local SQLite database, linked to git hash, file path, and timestamp.
- **Semantic diff** for prompts (diff-match-patch) with similarity score and significance flag.
- **Local-first LLM**: Ollama and llama.cpp backends over HTTP — no external APIs, no cloud services.
- **VSCode UI**: status bar indicator, command palette, quick-pick history, inline diff preview.
- **Configurable**: model, system prompt, backend, storage path, tokens, temperature, context lines.
- **Export/Import** prompt pairs as JSON for sharing or CI validation.

## Installation

### From source

```bash
git clone https://github.com/diffprompt/diffprompt.git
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

### Prerequisites

- VSCode 1.85+
- Node.js 18+ (building from source)
- Git (for diff parsing)
- (Optional) [Ollama](https://ollama.ai) or a llama.cpp server for LLM inference

## Usage

Open the command palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and search for **DiffPrompt**:

| Command | Description |
|---|---|
| **Generate Prompt from Diff** | Parse the current git diff, extract file context, open a markdown document with the structured prompt. |
| **Run Prompt via LLM** | Generate the prompt, send it to the configured local LLM, store the pair, show the response. |
| **Apply Suggestion** | Paste/select an AI suggestion, validate it, preview the diff, apply it. |
| **Show Prompt History** | Quick-pick of stored prompt/response pairs. |
| **Export / Import Prompt History** | JSON export/import of pairs. |
| **Semantic Diff for Prompts** | Compare two prompts; see insertions/deletions, similarity score, significance. |

### Typical workflow

1. Make a change in a git repository (staged or unstaged).
2. Run **Generate Prompt from Diff** — review the generated prompt.
3. Run **Run Prompt via LLM** — the prompt goes to your local Ollama/llama.cpp server; the response is stored.
4. Run **Apply Suggestion** — review the inline diff preview and confirm.
5. Browse **Show Prompt History** or **Export** pairs for sharing/CI.

### CLI

```bash
npm run build:core
node bin/diffprompt.js help
```

Commands: `generate`, `run`, `history`, `export`, `import`, `semantic-diff`. See [docs/CLI.md](docs/CLI.md).

### Configuration

| Setting | Default | Description |
|---|---|---|
| `diffprompt.model` | `llama3` | Model name for LLM requests |
| `diffprompt.systemPrompt` | *(assistant prompt)* | System prompt override |
| `diffprompt.storagePath` | *(empty)* | Custom SQLite path (empty = VSCode global storage) |
| `diffprompt.ollamaUrl` | `http://localhost:11434` | Ollama base URL |
| `diffprompt.backend` | `ollama` | `ollama` or `llama-cpp` |
| `diffprompt.llamaCppUrl` | `http://localhost:8080` | llama.cpp server base URL |
| `diffprompt.maxTokens` | `2048` | Max tokens to generate (1–32768) |
| `diffprompt.temperature` | `0.7` | Sampling temperature (0–2) |
| `diffprompt.includeFileContext` | `true` | Include file content context |
| `diffprompt.maxContextLines` | `50` | Max context lines per hunk (0–500) |

## Tests

```bash
npm test                  # Jest unit tests (234+)
npm run test:integration  # end-to-end pipeline: temp git repo + mock LLM + apply logic
npm run lint              # ESLint
```

## Becoming a plugin

DiffPrompt is structured as a thin VSCode shell over a standalone library:

- **`diffprompt-core`** — pure logic (git diff parsing, prompt generation, semantic diff, LLM client, SQLite tracker, apply-suggestion) with no VSCode dependency. Export it and reuse it in CLIs, scripts, or other tools. See [docs/INTEGRATION.md](docs/INTEGRATION.md).
- **VSCode extension** — commands, status bar, quick pick, diff preview. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

```bash
npm run build:core   # build the standalone package (diffprompt-core/dist)
```

## Troubleshooting

| Symptom | Fix |
|---|---|
| Extension doesn't activate | Run `npm run compile`; check the Extension Host output. |
| "No git diff found" | DiffPrompt reads staged → unstaged → `git diff HEAD`. Make sure the workspace is a git repo with changes. |
| Ollama connection errors | Verify Ollama is running (`ollama serve`) and `diffprompt.ollamaUrl` points at it. |
| "Model not found" | `ollama pull <model>` or check `diffprompt.model`. |
| SQLite errors | Check `diffprompt.storagePath` is writable. |
| Suggestion fails validation | The AI response must contain a parseable edit block; re-run or paste a well-formed suggestion. |
| Native module issues | `npx @electron/rebuild` or `npm rebuild better-sqlite3 --runtime=electron --target=<electron-version>`. |

## License

MIT
