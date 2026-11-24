# DiffPrompt Architecture

DiffPrompt is a VSCode extension with a **core logic layer** (`diffprompt-core`) that is fully decoupled from the editor. The extension is a thin UI shell over the core.

## Layers

```
┌─────────────────────────────────────────────────────────┐
│ VSCode extension (src/extension.ts, src/ui/*, src/config) │
│  - commands, status bar, quick pick, diff preview        │
├─────────────────────────────────────────────────────────┤
│ diffprompt-core (src/diffprompt-core/*)                  │
│  - gitDiffParser, promptGenerator, semanticDiff          │
│  - llmClient, promptTracker, applySuggestion             │
├─────────────────────────────────────────────────────────┤
│ Node.js / SQLite / Ollama / llama.cpp                    │
└─────────────────────────────────────────────────────────┘
```

### `src/diffprompt-core/` — pure logic (no VSCode)

| Module | Responsibility |
| --- | --- |
| `gitDiffParser.ts` | Parse unified diffs into `GitDiff` (files → hunks → lines). |
| `promptGenerator.ts` | Extract file context from the workspace; render structured prompts via a template engine. |
| `semanticDiff.ts` | Character-level diff via `diff-match-patch`; similarity score; edit distance. |
| `llmClient.ts` | Ollama / llama.cpp HTTP client with retries, timeouts, streaming. |
| `promptTracker.ts` | SQLite-backed storage of prompt/response pairs linked to git hashes, files, timestamps. |
| `applySuggestion.ts` | Parse AI responses into structured edits; validate; apply to file contents. |
| `index.ts` | Public API surface — re-exports everything above. |

### `src/` — VSCode shell

| Module | Responsibility |
| --- | --- |
| `extension.ts` | Activation, command registration, git invocation, orchestration. |
| `config.ts` | Typed config access, storage path resolution, validation. |
| `ui/statusBar.ts` | Status bar indicator (idle / generating / success / error). |
| `ui/historyQuickPick.ts` | Quick pick for prompt history. |
| `ui/diffView.ts` | Inline diff preview for suggestions. |

## Data flow

```
git diff ──► parseGitDiff ──► extractFileContext ──► generateStructuredPrompt
                                                          │
                                                          ▼
                                                    LlmClient.generate
                                                          │
                                                          ▼
                                          parseSuggestion → validateSuggestion
                                                          │
                                                          ▼
                                          applySuggestionToContents → WorkspaceEdit
                                                          │
                                                          ▼
                                                    PromptTracker.store
```

## Design principles

- **Core is editor-agnostic.** No `vscode` imports in `diffprompt-core`. The same code runs in the extension, the CLI, and third-party integrations.
- **Pure functions where possible.** Parsing, prompt generation, semantic diff, and suggestion application are pure; only file I/O and SQLite are side-effecting.
- **Local-first.** All LLM calls go to local Ollama/llama.cpp instances; no external APIs.
- **Storage is SQLite.** Prompt/response pairs are stored in a local database (WAL mode), linked to git hashes and file paths.

## Packaging

- `diffprompt-core/` — standalone npm package (built from `src/diffprompt-core` via `npm run build:core`).
- `bin/diffprompt.js` — CLI entry point using the built core.
- `out/extension.js` — bundled VSCode extension (esbuild).
