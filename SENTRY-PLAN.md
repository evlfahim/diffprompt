# DiffPrompt

> DiffPrompt automates prompt engineering by generating LLM prompts from git diffs, tracking context-response pairs, and applying AI suggestions directly to code, eliminating manual context copying.

Task: DiffPrompt: Generates LLM prompts automatically from git diffs, tracks prompt/response pairs, and offers one-click application of AI suggestions back to code, solving the friction of manual context copying for coding agents. #vscode #web _(idea from Jarvis)_

## Why it is better than what exists
- Generates prompts automatically from git diffs unlike PromptDiff which only compares existing prompts.
- Applies AI suggestions back to code with one-click diff preview unlike llm-git-commit which only generates text.
- Tracks prompt/response pairs linked to code changes unlike promptctl which lacks response tracking.
- Runs fully locally without paid services unlike many cloud-dependent tools.
- Provides semantic diff for prompts and behavioral tracking unlike divarun/PromptDiff which only diffs outputs.

## Features
- Auto-generate structured LLM prompts from git diffs with file context and history.
- One-click apply AI suggestions to code with inline diff preview and validation.
- Track prompt/response pairs linked to git hashes, files, and timestamps.
- Semantic diff for prompts to detect behavioral changes between versions.
- Local-first execution via Ollama/llama.cpp integration with no external APIs.
- VSCode integration with status bar, command palette, and quick pick history.
- Configurable system prompts and model selection per workspace.
- Export/Import prompt pairs for sharing or CI validation.

## Stack
TypeScript, VSCode API, Node.js, SQLite, Ollama/llama.cpp client, Jest

## Becoming a plugin
VSCode Extension with core logic isolated in `diffprompt-core` package; exposes CLI and API for external use.

## Steps
- [x] 1. Scaffold VSCode extension with TypeScript, configure build pipeline, and verify hello-world activation.
- [x] 2. Implement `diffprompt-core` package with git diff parser and semantic diff utility using `diff-match-patch` and local embeddings.
- [x] 3. Implement the `extractFileContext` function in `promptGenerator.ts` to read file contents from the workspace and attach them to the diff structure.
- [x] 4. Implement the `generateStructuredPrompt` function using the local template engine to combine diffs and file context into a final prompt string.
- [x] 5. Add unit tests for `extractFileContext` and `generateStructuredPrompt` to verify file reading and template rendering logic.
- [x] 6. Integrate local LLM client wrapper to execute prompts via Ollama/llama.cpp without external APIs.
- [x] 7. Build SQLite-based tracker to store prompt/response pairs linked to git hashes and file paths.
- [x] 8. Develop "Apply Suggestion" command that parses AI response, validates code structure, and applies changes via VSCode `WorkspaceEdit`.
- [x] 9. Implement VSCode UI: Status bar indicator, Quick Pick menu for prompt history, and inline diff view for suggestions.
- [x] 10. Connect UI to core logic, add command palette entries, and handle error states gracefully.
- [x] 11. Add configuration system for model selection, system prompt overrides, and storage path.
- [x] 12. Write unit tests for diff parsing, prompt generation, and tracker using `jest`.
- [x] 13. Create integration test script that simulates a git diff, generates a prompt, calls mock LLM, and verifies apply logic.
- [x] 14. Package extension into `.vsix`, verify installation in a fresh VSCode instance.
- [x] 15. Write comprehensive README with usage examples, configuration docs, and troubleshooting.
- [x] 16. Document plugin architecture, export `diffprompt-core` API, and provide instructions for CLI usage or third-party integrations.
- [x] 17. Fix CLI --help handling and usage errors so all commands print help and exit 0, with clean errors for missing/unreadable files
- [x] 18. Validate imported JSON entries and reject malformed records before storing
- [ ] 19. Validate --max-context as a number and reject NaN/non-numeric values
- [ ] 20. Constrain --apply file paths to the workspace and reject path traversal before writing
