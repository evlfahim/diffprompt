#!/usr/bin/env node
/**
 * DiffPrompt CLI
 *
 * Usage:
 *   diffprompt generate [--workspace <dir>] [--system <prompt>] [--max-context <n>]
 *   diffprompt run [--workspace <dir>] [--model <name>] [--backend ollama|llama-cpp]
 *                  [--base-url <url>] [--db <path>] [--apply]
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

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const command = args._[0];
  const core = loadCore();

  switch (command) {
    case 'generate': {
      const workspace = path.resolve(args.workspace || process.cwd());
      const rawDiff = getGitDiff(workspace);
      if (!rawDiff.trim()) {
        console.error('No git diff found (no staged, unstaged, or HEAD changes).');
        process.exit(1);
      }
      const gitDiff = core.parseGitDiff(rawDiff);
      const fileContents = core.extractFileContext(gitDiff, workspace);
      const generated = core.generateStructuredPrompt(rawDiff, fileContents, {
        systemPrompt: args.system,
        includeFileContext: args['no-context'] ? false : true,
        maxContextLines: args['max-context'] ? Number(args['max-context']) : 50,
      });
      console.log(generated.prompt);
      break;
    }

    case 'run': {
      const workspace = path.resolve(args.workspace || process.cwd());
      const rawDiff = getGitDiff(workspace);
      if (!rawDiff.trim()) {
        console.error('No git diff found.');
        process.exit(1);
      }
      const gitHash = getGitHash(workspace);
      const gitDiff = core.parseGitDiff(rawDiff);
      const fileContents = core.extractFileContext(gitDiff, workspace);
      const generated = core.generateStructuredPrompt(rawDiff, fileContents, {
        systemPrompt: args.system,
        maxContextLines: args['max-context'] ? Number(args['max-context']) : 50,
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
          const target = path.join(workspace, p);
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
        console.error('No history found (database does not exist).');
        process.exit(1);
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
      const entries = JSON.parse(fs.readFileSync(file, 'utf-8'));
      if (!Array.isArray(entries)) {
        console.error('Import file must contain a JSON array of entries.');
        process.exit(1);
      }
      const dbPath = args.db || defaultDbPath();
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
      const tracker = new core.PromptTracker({ dbPath });
      tracker.initialize();
      tracker.importAll(entries);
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
      const oldText = fs.readFileSync(oldFile, 'utf-8');
      const newText = fs.readFileSync(newFile, 'utf-8');
      const threshold = args.threshold ? Number(args.threshold) : 0.1;
      console.log(core.describeSemanticDiff(oldText, newText, threshold));
      break;
    }

    case undefined:
    case 'help':
    case '--help':
    case '-h':
      console.log(`DiffPrompt CLI

Commands:
  generate          Generate a structured prompt from the current git diff
  run               Generate a prompt and send it to a local LLM (Ollama/llama.cpp)
  history           Show stored prompt/response pairs
  export            Export history to a JSON file
  import <file>     Import history from a JSON file
  semantic-diff     Compare two prompt files semantically

Run \`diffprompt <command> --help\` for command-specific options.`);
      break;

    default:
      console.error(`Unknown command: ${command}`);
      process.exit(1);
  }
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
