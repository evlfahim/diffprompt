# DiffPrompt

> DiffPrompt automates prompt engineering by generating LLM prompts from git diffs, tracking context-response pairs, and applying AI suggestions directly to code, eliminating manual context copying.

## Features

- **Auto-generate structured LLM prompts** from git diffs with file context and history.
- **One-click apply AI suggestions** to code with inline diff preview and validation.
- **Track prompt/response pairs** linked to git hashes, files, and timestamps.
- **Semantic diff for prompts** to detect behavioral changes between versions.
- **Local-first execution** via Ollama/llama.cpp integration with no external APIs.
- **VSCode integration** with status bar, command palette, and quick pick history.
- **Configurable system prompts** and model selection per workspace.
- **Export/Import** prompt pairs for sharing or CI validation.

## Prerequisites

- VSCode 1.85+
- Node.js 18+
- (Optional) [Ollama](https://ollama.ai) running locally for LLM inference

## Installation

1. Clone the repository.
2. Install dependencies:

```bash
npm install
```

3. Compile the extension:

```bash
npm run compile
```

4. Open the project in VSCode and press `F5` to launch the extension host, or use the command palette:
   - **Run Extension** — launches a new VSCode window with DiffPrompt loaded.
   - **Extension Tests** — runs the extension test suite.

## Usage

### Command Palette

Open the command palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and search for "DiffPrompt":

| Command | Description |
|---|---|
| **DiffPrompt: Hello World** | Verify the extension is active |
| **DiffPrompt: Generate Prompt from Diff** | Generate an LLM prompt from the current git diff |
| **DiffPrompt: Apply Suggestion** | Apply an AI suggestion to the current file |
| **DiffPrompt: Show Prompt History** | View the history of generated prompts and responses |
| **DiffPrompt: Export Prompt History** | Export prompt/response pairs to a JSON file |
| **DiffPrompt: Import Prompt History** | Import prompt/response pairs from a JSON file |
| **DiffPrompt: Semantic Diff for Prompts** | Compare two prompts semantically |

### Configuration

Open VSCode settings (`Ctrl+,` / `Cmd+,`) and search for "DiffPrompt", or edit `settings.json`:

```json
{
  "diffprompt.model": "llama3",
  "diffprompt.systemPrompt": "You are a helpful coding assistant. Analyze the provided git diff and suggest improvements to the code.",
  "diffprompt.storagePath": "",
  "diffprompt.ollamaUrl": "http://localhost:11434"
}
```

| Setting | Default | Description |
|---|---|---|
| `diffprompt.model` | `llama3` | Default model for LLM requests |
| `diffprompt.systemPrompt` | *(see above)* | System prompt used for LLM requests |
| `diffprompt.storagePath` | *(empty)* | Custom path for the SQLite database |
| `diffprompt.ollamaUrl` | `http://localhost:11434` | URL of the local Ollama instance |

## Development

### Build Pipeline

- **esbuild** bundles `src/extension.ts` → `out/extension.js`
- **TypeScript** compiles and type-checks the source
- **ESLint** lints the source code

```bash
# Compile once
npm run compile

# Watch for changes
npm run watch

# Production build (minified)
npm run package
```

### Testing

```bash
npm test
```

Tests are located in `src/__tests__/` and use Jest. The mock `vscode` module in `src/__tests__/mocks/vscode.ts` provides stubs for all VSCode API calls.

### Project Structure

```
├── src/
│   ├── extension.ts          # VSCode extension entry point
│   └── __tests__/
│       ├── build.test.js     # Build output verification tests
│       └── mocks/
│           └── vscode.ts     # VSCode API mock for Jest
├── out/                      # Compiled output (gitignored)
├── esbuild.js                # Build script
├── tsconfig.json             # TypeScript configuration
├── jest.config.js            # Jest configuration
├── .eslintrc.js              # ESLint configuration
├── package.json              # Extension manifest
└── README.md                 # This file
```

## Architecture

DiffPrompt is designed as a modular VSCode extension:

1. **Core Logic** — Git diff parsing, prompt generation, semantic diff, and suggestion application live in isolated modules.
2. **VSCode Integration** — The extension entry point (`src/extension.ts`) wires commands, UI elements, and configuration to the core.
3. **Storage** — Prompt/response pairs are persisted in SQLite (via `better-sqlite3`), linked to git hashes and file paths.
4. **LLM Client** — A local-first client wrapper communicates with Ollama or llama.cpp without external APIs.

## Troubleshooting

- **"Extension not activating"** — Ensure `npm run compile` succeeded and `out/extension.js` exists.
- **Ollama connection errors** — Verify Ollama is running at the URL specified in `diffprompt.ollamaUrl`.
- **TypeScript errors** — Run `npx tsc --noEmit` to check for type errors before compiling.

## License

MIT
