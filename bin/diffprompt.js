#!/usr/bin/env node
/**
 * DiffPrompt CLI
 *
 * Usage:
 *   diffprompt generate [--workspace <dir>] [--system <prompt>] [--max-context <n>] [--no-context]
 *   diffprompt run [--workspace <dir>] [--model <name>] [--backend ollama|llama-cpp]
 *                  [--base-url <url>] [--db <path>] [--max-context <n>] [--apply]
 *   diffprompt history [--db <path>] [--limit <n>] [--json]
 *   diffprompt export [--db <path>] [--out <file>]
 *   diffprompt import <file> [--db <path>]
 *   diffprompt semantic-diff <old-file> <new-file> [--threshold <n>]
 *
 * The CLI uses the built diffprompt-core package (diffprompt-core/dist).
 * Run `npm run build:core` first.
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const CORE = path.join(ROOT, 'diffprompt-core', 'dist', 'index.js');

const HELP = {
  _: `DiffPrompt CLI

Commands:
  generate          Generate a structured prompt from the current git diff
  run               Generate a prompt and send it to a local LLM (Ollama/llama.cpp)
  history           Show stored prompt/response pairs
  export            Export history to a JSON file
  import <file>     Import history from a JSON file
  semantic-diff     Compare two prompt files semantically

Run \`diffprompt <command> --help\` for command-specific options.`,
  generate: `Usage: diffprompt generate [options]

Generate a structured LLM prompt from the current git diff.

Options:
  --workspace <dir>   Git repository to inspect (default: cwd)
  --system <prompt>   Override the system prompt
  --max-context <n>   Max file-context lines per file (default: 50)
  --no-context        Exclude file context from the prompt
  -h, --help          Show this help`,
  run: `Usage: diffprompt run [options]

Generate a prompt and send it to a local LLM (Ollama/llama.cpp).

Options:
  --workspace <dir>   Git repository to inspect (default: cwd)
  --model <name>      Model name (default: llama3)
  --backend <name>    ollama (default) or llama-cpp
  --base-url <url>    LLM endpoint (default: http://localhost:11434 for ollama,
                      http://localhost:8080 for llama-cpp)
  --db <path>         SQLite database path (default: ~/.diffprompt/diffprompt.db)
  --max-context <n>   Max file-context lines per file (default: 50)
  --system <prompt>   Override the system prompt
  --apply             Apply the AI suggestion to files in the workspace
  -h, --help          Show this help`,
  history: `Usage: diffprompt history [options]

Show stored prompt/response pairs.

Options:
  --db <path>   SQLite database path (default: ~/.diffprompt/diffprompt.db)
  --limit <n>   Show only the most recent n entries
  --json        Output as JSON
  -h, --help    Show this help`,
  export: `Usage: diffprompt export [options]

Export history to a JSON file.

Options:
  --db <path>   SQLite database path (default: ~/.diffprompt/diffprompt.db)
  --out <file>  Output file (default: ./diffprompt-history.json)
  -h, --help    Show this help`,
  import: `Usage: diffprompt import <file> [options]

Import history from a JSON file.

Options:
  --db <path>   SQLite database path (default: ~/.diffprompt/diffprompt.db)
  -h, --help    Show this help`,
  'semantic-diff': `Usage: diffprompt semantic-diff <old-file> <new-file> [options]

Compare two prompt files semantically.

Options:
  --threshold <n>   Similarity threshold (default: 0.1)
  -h, --help        Show this help`,
};

function loadCore() {
  if (!fs.existsSync(CORE)) {
    console.error('diffprompt-core is not built. Run `npm run build:core` first.');
    process.exit(1);
  }
  return require(CORE);
}

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) {
        args[key] = true;
      } else {
        args[key] = next;
        i++;
      }
    } else {
      args._.push(a);
    }
  }
  return args;
}

function runGit(args, cwd) {
  return execSync(`git ${args}`, { cwd, encoding: 'utf-8', maxBuffer: 20 * 1024 * 1024 });
}

function getGitDiff(cwd) {
  try {
    const staged = runGit('diff --cached', cwd);
    if (staged.trim()) return staged;
  } catch { /* ignore */ }
  try {
    const unstaged = runGit('diff', cwd);
    if (unstaged.trim()) return unstaged;
  } catch { /* ignore */ }
  try {
    return runGit('diff HEAD', cwd);
  } catch {
    return '';
  }
}

function getGitHash(cwd) {
  try {
    return runGit('rev-parse HEAD', cwd).trim();
  } catch {
    return 'unknown';
  }
}

function defaultDbPath() {
  return path.join(os.homedir(), '.diffprompt', 'diffprompt.db');
}

function parseMaxContext(value) {
  if (value === undefined) return 50;
  const n = Number(value);
  if (Number.isNaN(n) || !Number.isFinite(n) || !Number.isInteger(n) || n < 0) {
    fail(`--max-context must be a non-negative integer, got: ${value}`);
  }
  return n;
}

function readFileClean(file, label) {
  try {
    return fs.readFileSync(file, 'utf-8');
  } catch (err) {
    if (err.code === 'ENOENT') {
      console.error(`Error: ${label} not found: ${file}`);
    } else if (err.code === 'EACCES') {
      console.error(`Error: ${label} is not readable: ${file}`);
    } else {
      console.error(`Error: could not read ${label}: ${file} (${err.message})`);
    }
    process.exit(1);
  }
}

function fail(msg) {
  console.error(`Error: ${msg}`);
  process.exit(1);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const command = args._[0];

  // Help handling: any command with --help/-h prints help and exits 0.
  const wantsHelp = args.help || args.h;
  if (command === undefined || command === 'help' || command === '--help' || command === '-h') {
    console.log(HELP._);
    process.exit(0);
  }
  if (wantsHelp) {
    if (HELP[command]) {
      console.log(HELP[command]);
      process.exit(0);
    }
    console.error(`Unknown command: ${command}`);
    console.error(`Run \`diffprompt --help\` for usage.`);
    process.exit(1);
  }

  const core = loadCore();

  switch (command) {
    case 'generate': {
      const workspace = path.resolve(args.workspace || process.cwd());
      if (!fs.existsSync(workspace)) fail(`workspace not found: ${workspace}`);
      const rawDiff = getGitDiff(workspace);
      if (!rawDiff.trim()) {
        fail('No git diff found (no staged, unstaged, or HEAD changes).');
      }
      const gitDiff = core.parseGitDiff(rawDiff);
      const fileContents = core.extractFileContext(gitDiff, workspace);
      const generated = core.generateStructuredPrompt(rawDiff, fileContents, {
        systemPrompt: args.system,
        includeFileContext: args['no-context'] ? false : true,
        maxContextLines: parseMaxContext(args['max-context']),
      });
      console.log(generated.prompt);
      break;
    }

    case 'run': {
      const workspace = path.resolve(args.workspace || process.cwd());
      if (!fs.existsSync(workspace)) fail(`workspace not found: ${workspace}`);
      const rawDiff = getGitDiff(workspace);
      if (!rawDiff.trim()) {
        fail('No git diff found.');
      }
      const gitHash = getGitHash(workspace);
      const gitDiff = core.parseGitDiff(rawDiff);
      const fileContents = core.extractFileContext(gitDiff, workspace);
      const generated = core.generateStructuredPrompt(rawDiff, fileContents, {
        systemPrompt: args.system,
        maxContextLines: parseMaxContext(args['max-context']),
      });
      const backend = args.backend === 'llama-cpp' ? 'llama-cpp' : 'ollama';
      const client = backend === 'llama-cpp'
        ? core.createLlamaCppClient({ baseUrl: args['base-url'] || 'http://localhost:8080', model: args.model || 'llama3' })
        : core.createOllamaClient({ baseUrl: args['base-url'] || 'http://localhost:11434', model: args.model || 'llama3' });
      const response = await client.generate(generated.prompt, generated.systemPrompt);
      console.log('--- LLM response ---');
      console.log(response.text);

      const dbPath = args.db || defaultDbPath();
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
      const tracker = new core.PromptTracker({ dbPath });
      tracker.initialize();
      const filePath = gitDiff.files[0]?.newPath ?? gitDiff.files[0]?.oldPath ?? '';
      tracker.store(generated, response.text, gitHash, filePath, response.model);
      tracker.close();
      console.error(`\nStored pair in ${dbPath}`);

      if (args.apply) {
        const parsed = core.parseSuggestion(response.text, filePath);
        const validation = core.validateSuggestion(parsed);
        if (!validation.valid) {
          console.error('Suggestion validation failed:');
          for (const e of validation.errors) console.error(`  - ${e}`);
          process.exit(1);
        }
        const contents = {};
        for (const [p, c] of Object.entries(fileContents)) contents[p] = c;
        const updated = core.applySuggestionToContents(contents, parsed);
        for (const [p, content] of Object.entries(updated)) {
          let target;
          try {
            target = core.resolveWorkspacePath(workspace, p);
          } catch (err) {
            console.error(`Refusing to write outside workspace: ${p} (${err.message})`);
            process.exit(1);
          }
          fs.mkdirSync(path.dirname(target), { recursive: true });
          fs.writeFileSync(target, content);
          console.log(`Applied suggestion to ${p}`);
        }
      }
      break;
    }

    case 'history': {
      const dbPath = args.db || defaultDbPath();
      if (!fs.existsSync(dbPath)) {
        console.log('No history found (database does not exist).');
        break;
      }
      const tracker = new core.PromptTracker({ dbPath });
      tracker.initialize();
      let entries = tracker.getAll();
      if (args.limit) entries = entries.slice(0, Number(args.limit));
      tracker.close();
      if (args.json) {
        console.log(JSON.stringify(entries, null, 2));
      } else {
        for (const e of entries) {
          console.log(`[${e.timestamp}] ${e.filePath} (${e.model})`);
          console.log(`  hash: ${e.gitHash}`);
          console.log(`  prompt: ${e.fullPrompt.slice(0, 120).replace(/\n/g, ' ')}...`);
          console.log(`  response: ${e.response.slice(0, 120).replace(/\n/g, ' ')}...`);
        }
        console.log(`\n${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}`);
      }
      break;
    }

    case 'export': {
      const dbPath = args.db || defaultDbPath();
      if (!fs.existsSync(dbPath)) {
        fail('No history found (database does not exist).');
      }
      const tracker = new core.PromptTracker({ dbPath });
      tracker.initialize();
      const entries = tracker.exportAll();
      tracker.close();
      const out = args.out || path.join(process.cwd(), 'diffprompt-history.json');
      fs.writeFileSync(out, JSON.stringify(entries, null, 2));
      console.log(`Exported ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'} to ${out}`);
      break;
    }

    case 'import': {
      const file = args._[1];
      if (!file) {
        console.error('Usage: diffprompt import <file> [--db <path>]');
        process.exit(1);
      }
      const raw = readFileClean(file, 'import file');
      let entries;
      try {
        entries = JSON.parse(raw);
      } catch (err) {
        fail(`import file is not valid JSON: ${err.message}`);
      }
      if (!Array.isArray(entries)) {
        fail('Import file must contain a JSON array of entries.');
      }
      const dbPath = args.db || defaultDbPath();
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
      const tracker = new core.PromptTracker({ dbPath });
      tracker.initialize();
      try {
        tracker.importAll(entries);
      } catch (err) {
        tracker.close();
        fail(`Import rejected: ${err.message}`);
      }
      tracker.close();
      console.log(`Imported ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'} into ${dbPath}`);
      break;
    }

    case 'semantic-diff': {
      const [oldFile, newFile] = args._.slice(1);
      if (!oldFile || !newFile) {
        console.error('Usage: diffprompt semantic-diff <old-file> <new-file> [--threshold <n>]');
        process.exit(1);
      }
      const oldText = readFileClean(oldFile, 'old file');
      const newText = readFileClean(newFile, 'new file');
      const threshold = args.threshold !== undefined ? Number(args.threshold) : 0.1;
      if (Number.isNaN(threshold)) fail(`--threshold must be a number, got: ${args.threshold}`);
      console.log(core.describeSemanticDiff(oldText, newText, threshold));
      break;
    }

    default:
      console.error(`Unknown command: ${command}`);
      console.error(`Run \`diffprompt --help\` for usage.`);
      process.exit(1);
  }
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
