# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.1.0] - 2026-11-24

### Added
- VSCode extension with commands: Generate Prompt from Diff, Run Prompt via LLM, Apply Suggestion, Show Prompt History, Export/Import Prompt History, Semantic Diff for Prompts, Hello World.
- `diffprompt-core` package: git diff parser, prompt generator (file context + template engine), semantic diff (diff-match-patch), Ollama/llama.cpp LLM client, SQLite prompt/response tracker, apply-suggestion logic.
- Status bar indicator, quick-pick history browser, inline diff preview for suggestions.
- Configuration: model, system prompt, backend, storage path, max tokens, temperature, file-context inclusion, max context lines.
- CLI (`diffprompt`) with `generate`, `run`, `history`, `export`, `import`, `semantic-diff` commands.
- Export/import of prompt/response pairs as JSON with validation of imported entries.
- Workspace-constrained `--apply` path resolution (rejects traversal/symlink escapes).
- Unit tests (Jest) and an end-to-end integration test (temp git repo + mock LLM).
