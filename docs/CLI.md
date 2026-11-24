# DiffPrompt CLI

The CLI wraps the `diffprompt-core` package and is useful for CI, scripting, and third-party integrations.

## Install / build

```bash
npm install
npm run build:core   # builds diffprompt-core/dist
```

The CLI is invoked via:

```bash
node bin/diffprompt.js <command> [options]
# or, after `npm link`:
diffprompt <command> [options]
```

## Commands

### `generate`
Generate a structured prompt from the current git diff.

```bash
diffprompt generate [--workspace <dir>] [--system <prompt>] [--max-context <n>] [--no-context]
```

### `run`
Generate a prompt, send it to a local LLM, store the pair, and optionally apply the suggestion.

```bash
diffprompt run [--workspace <dir>] [--model <name>] [--backend ollama|llama-cpp]
               [--base-url <url>] [--db <path>] [--apply] [--system <prompt>]
```

- `--apply` parses the response, validates it, and writes the updated files to the workspace.
- The pair is stored in the SQLite database (default `~/.diffprompt/diffprompt.db`).

### `history`
Show stored prompt/response pairs.

```bash
diffprompt history [--db <path>] [--limit <n>] [--json]
```

### `export`
Export history to a JSON file.

```bash
diffprompt export [--db <path>] [--out <file>]
```

### `import`
Import history from a JSON file.

```bash
diffprompt import <file> [--db <path>]
```

### `semantic-diff`
Compare two prompt files semantically.

```bash
diffprompt semantic-diff <old-file> <new-file> [--threshold <n>]
```

## Examples

```bash
# Generate a prompt for the current diff and print it
diffprompt generate

# Run the full pipeline against a local Ollama instance
diffprompt run --model llama3 --base-url http://localhost:11434

# Run and apply the suggestion
diffprompt run --model llama3 --apply

# Export history for CI validation
diffprompt export --out history.json

# Import history into a fresh database
diffprompt import history.json --db /tmp/fresh.db
```

## Exit codes

- `0` — success
- `1` — error (no diff, validation failure, missing database, etc.)
