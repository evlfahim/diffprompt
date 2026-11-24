import * as vscode from 'vscode';
import { execFile } from 'child_process';
import { promisify } from 'util';
import * as path from 'path';
import * as fs from 'fs';
import {
  parseGitDiff,
  generateStructuredPrompt,
  generatePromptFromWorkspace,
  extractFileContext,
  computeSemanticDiff,
  describeSemanticDiff,
  createOllamaClient,
  createLlamaCppClient,
  LlmError,
  PromptTracker,
  parseSuggestion,
  validateSuggestion,
  applySuggestionToContents,
  resolveWorkspacePath,
  type GeneratedPrompt,
  type StoredPromptResponse,
} from './diffprompt-core';
import { StatusBarManager } from './ui/statusBar';
import { getConfig, resolveStoragePath, validateConfig } from './config';
import { showHistoryQuickPick, showHistoryEntry } from './ui/historyQuickPick';
import { showDiffPreview, confirmDiffPreview } from './ui/diffView';

const execFileAsync = promisify(execFile);

function getWorkspaceFolder(): vscode.WorkspaceFolder | undefined {
  return vscode.workspace.workspaceFolders?.[0];
}

async function runGit(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd, maxBuffer: 20 * 1024 * 1024 });
  return stdout;
}

async function getCurrentGitHash(cwd: string): Promise<string> {
  try {
    return (await runGit(['rev-parse', 'HEAD'], cwd)).trim();
  } catch {
    return 'unknown';
  }
}

async function getGitDiff(cwd: string): Promise<string> {
  // Prefer staged diff; fall back to unstaged; fall back to HEAD diff
  try {
    const staged = await runGit(['diff', '--cached'], cwd);
    if (staged.trim()) return staged;
  } catch { /* not a git repo or no staged changes */ }
  try {
    const unstaged = await runGit(['diff'], cwd);
    if (unstaged.trim()) return unstaged;
  } catch { /* ignore */ }
  try {
    return await runGit(['diff', 'HEAD'], cwd);
  } catch {
    return '';
  }
}

function createTracker(context: vscode.ExtensionContext): PromptTracker {
  const cfg = getConfig();
  const dbPath = resolveStoragePath(cfg, context.globalStorageUri);
  if (dbPath) {
    try {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    } catch { /* ignore */ }
  }
  return new PromptTracker(dbPath ? { dbPath } : { inMemory: true });
}

export function activate(context: vscode.ExtensionContext) {
  console.log('DiffPrompt is now active!');

  const tracker = createTracker(context);
  context.subscriptions.push({ dispose: () => tracker.close() });

  // Validate configuration on activation and on change
  const issues = validateConfig(getConfig());
  if (issues.length > 0) {
    vscode.window.showWarningMessage(
      `DiffPrompt: Configuration issues — ${issues.map(i => `${i.key}: ${i.message}`).join('; ')}`
    );
  }
  context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(e => {
    if (e.affectsConfiguration('diffprompt')) {
      const newIssues = validateConfig(getConfig());
      if (newIssues.length > 0) {
        vscode.window.showWarningMessage(
          `DiffPrompt: Configuration issues — ${newIssues.map(i => `${i.key}: ${i.message}`).join('; ')}`
        );
      }
    }
  }));

  const statusBar = new StatusBarManager(() => {
    void showHistoryCommand();
  });
  context.subscriptions.push(statusBar);

  // ─── Hello world ──────────────────────────────────────────────────────────
  context.subscriptions.push(vscode.commands.registerCommand('diffprompt.helloWorld', () => {
    vscode.window.showInformationMessage('Hello from DiffPrompt! 🚀');
  }));

  // ─── Generate prompt from diff ────────────────────────────────────────────
  context.subscriptions.push(vscode.commands.registerCommand('diffprompt.generatePrompt', async () => {
    await generatePromptCommand(statusBar, tracker, context);
  }));

  // ─── Apply suggestion ─────────────────────────────────────────────────────
  context.subscriptions.push(vscode.commands.registerCommand('diffprompt.applySuggestion', async () => {
    await applySuggestionCommand(statusBar);
  }));

  // ─── Show history ─────────────────────────────────────────────────────────
  context.subscriptions.push(vscode.commands.registerCommand('diffprompt.showHistory', async () => {
    await showHistoryCommand();
  }));

  // ─── Export history ───────────────────────────────────────────────────────
  context.subscriptions.push(vscode.commands.registerCommand('diffprompt.exportHistory', async () => {
    await exportHistoryCommand(statusBar, tracker);
  }));

  // ─── Import history ───────────────────────────────────────────────────────
  context.subscriptions.push(vscode.commands.registerCommand('diffprompt.importHistory', async () => {
    await importHistoryCommand(statusBar, tracker);
  }));

  // ─── Semantic diff ────────────────────────────────────────────────────────
  context.subscriptions.push(vscode.commands.registerCommand('diffprompt.semanticDiff', async () => {
    await semanticDiffCommand(statusBar);
  }));

  // ─── Run prompt via LLM ───────────────────────────────────────────────────
  context.subscriptions.push(vscode.commands.registerCommand('diffprompt.runPrompt', async () => {
    await runPromptCommand(statusBar, tracker);
  }));

  vscode.window.showInformationMessage('Welcome to DiffPrompt! Use Ctrl+Shift+P and search for "DiffPrompt" to get started.');

  async function showHistoryCommand(): Promise<void> {
    const entry = await showHistoryQuickPick({ tracker });
    if (entry) {
      await showHistoryEntry(entry);
    }
  }
}

// ─── Command implementations ───────────────────────────────────────────────────

async function generatePromptCommand(
  statusBar: StatusBarManager,
  tracker: PromptTracker,
  context: vscode.ExtensionContext
): Promise<void> {
  const workspaceFolder = getWorkspaceFolder();
  if (!workspaceFolder) {
    statusBar.setState('error', 'no workspace');
    vscode.window.showErrorMessage('DiffPrompt: No workspace folder open.');
    return;
  }

  statusBar.setState('active', 'generating prompt');
  try {
    const rawDiff = await getGitDiff(workspaceFolder.uri.fsPath);
    if (!rawDiff.trim()) {
      statusBar.setState('idle');
      vscode.window.showInformationMessage('DiffPrompt: No git diff found (no staged, unstaged, or HEAD changes).');
      return;
    }

    const cfg = getConfig();
    const gitHash = await getCurrentGitHash(workspaceFolder.uri.fsPath);
    const gitDiff = parseGitDiff(rawDiff);
    const fileContents = extractFileContext(gitDiff, workspaceFolder.uri.fsPath);

    const prompt = generateStructuredPrompt(rawDiff, fileContents, {
      systemPrompt: cfg.systemPrompt || undefined,
      includeFileContext: cfg.includeFileContext,
      maxContextLines: cfg.maxContextLines,
    });

    // Store pending entry
    const filePath = gitDiff.files[0]?.newPath ?? gitDiff.files[0]?.oldPath ?? '';
    const stored = tracker.storePending(prompt, gitHash, filePath, {
      backend: cfg.backend,
      model: cfg.model,
    });

    // Show the generated prompt in a document
    const doc = await vscode.workspace.openTextDocument({
      language: 'markdown',
      content: [
        `# DiffPrompt — Generated Prompt`,
        ``,
        `- **Git hash:** ${gitHash}`,
        `- **Files changed:** ${gitDiff.files.length}`,
        `- **Additions:** ${gitDiff.totalAdditions} / **Deletions:** ${gitDiff.totalDeletions}`,
        `- **Stored entry:** ${stored.id}`,
        ``,
        `## System Prompt`,
        ``,
        prompt.systemPrompt,
        ``,
        `## User Prompt`,
        ``,
        prompt.userPrompt,
      ].join('\n'),
    });
    await vscode.window.showTextDocument(doc, { preview: true });

    statusBar.setState('success', 'prompt generated');
    setTimeout(() => statusBar.setState('idle'), 3000);
    vscode.window.showInformationMessage(`DiffPrompt: Generated prompt for ${gitDiff.files.length} file(s).`);
  } catch (err: any) {
    statusBar.setState('error', 'generation failed');
    vscode.window.showErrorMessage(`DiffPrompt: Failed to generate prompt — ${err.message ?? err}`);
  }
}

async function runPromptCommand(statusBar: StatusBarManager, tracker: PromptTracker): Promise<void> {
  const workspaceFolder = getWorkspaceFolder();
  if (!workspaceFolder) {
    statusBar.setState('error', 'no workspace');
    vscode.window.showErrorMessage('DiffPrompt: No workspace folder open.');
    return;
  }

  const cfg = getConfig();
  const rawDiff = await getGitDiff(workspaceFolder.uri.fsPath);
  if (!rawDiff.trim()) {
    vscode.window.showInformationMessage('DiffPrompt: No git diff found.');
    return;
  }

  statusBar.setState('active', 'calling LLM');
  try {
    const gitHash = await getCurrentGitHash(workspaceFolder.uri.fsPath);
    const gitDiff = parseGitDiff(rawDiff);
    const fileContents = extractFileContext(gitDiff, workspaceFolder.uri.fsPath);
    const prompt = generateStructuredPrompt(rawDiff, fileContents, {
      systemPrompt: cfg.systemPrompt || undefined,
      includeFileContext: cfg.includeFileContext,
      maxContextLines: cfg.maxContextLines,
    });

    const client = cfg.backend === 'llama-cpp'
      ? createLlamaCppClient({ baseUrl: cfg.llamaCppUrl, model: cfg.model, maxTokens: cfg.maxTokens, temperature: cfg.temperature })
      : createOllamaClient({ baseUrl: cfg.ollamaUrl, model: cfg.model, maxTokens: cfg.maxTokens, temperature: cfg.temperature });

    const response = await client.generate(prompt.prompt, prompt.systemPrompt);

    const filePath = gitDiff.files[0]?.newPath ?? gitDiff.files[0]?.oldPath ?? '';
    tracker.store(prompt, response.text, gitHash, filePath, response.model, {
      backend: cfg.backend,
      latency: response.latency,
      promptTokens: response.promptTokens,
      responseTokens: response.responseTokens,
    });

    const doc = await vscode.workspace.openTextDocument({
      language: 'markdown',
      content: [
        `# DiffPrompt — LLM Response`,
        ``,
        `- **Model:** ${response.model}`,
        `- **Latency:** ${response.latency}ms`,
        `- **Git hash:** ${gitHash}`,
        ``,
        response.text,
      ].join('\n'),
    });
    await vscode.window.showTextDocument(doc, { preview: true });

    statusBar.setState('success', 'response received');
    setTimeout(() => statusBar.setState('idle'), 3000);
  } catch (err: any) {
    statusBar.setState('error', 'LLM call failed');
    if (err instanceof LlmError) {
      vscode.window.showErrorMessage(`DiffPrompt: LLM error (${err.code}) — ${err.message}`);
    } else {
      vscode.window.showErrorMessage(`DiffPrompt: LLM call failed — ${err.message ?? err}`);
    }
  }
}

async function exportHistoryCommand(statusBar: StatusBarManager, tracker: PromptTracker): Promise<void> {
  try {
    const entries = tracker.exportAll();
    if (entries.length === 0) {
      vscode.window.showInformationMessage('DiffPrompt: No history to export.');
      return;
    }
    const uri = await vscode.window.showSaveDialog({
      defaultUri: vscode.Uri.file(path.join(getWorkspaceFolder()?.uri.fsPath ?? '', 'diffprompt-history.json')),
      filters: { 'JSON': ['json'] },
      saveLabel: 'Export',
    });
    if (!uri) return;
    fs.writeFileSync(uri.fsPath, JSON.stringify(entries, null, 2), 'utf8');
    statusBar.setState('success', 'history exported');
    setTimeout(() => statusBar.setState('idle'), 3000);
    vscode.window.showInformationMessage(`DiffPrompt: Exported ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}.`);
  } catch (err: any) {
    statusBar.setState('error', 'export failed');
    vscode.window.showErrorMessage(`DiffPrompt: Export failed — ${err.message ?? err}`);
  }
}

async function importHistoryCommand(statusBar: StatusBarManager, tracker: PromptTracker): Promise<void> {
  try {
    const uris = await vscode.window.showOpenDialog({
      filters: { 'JSON': ['json'] },
      canSelectMany: false,
      openLabel: 'Import',
    });
    if (!uris || uris.length === 0) return;
    const raw = fs.readFileSync(uris[0].fsPath, 'utf8');
    const entries = JSON.parse(raw);
    if (!Array.isArray(entries)) {
      throw new Error('File does not contain an array of history entries');
    }
    tracker.importAll(entries);
    statusBar.setState('success', 'history imported');
    setTimeout(() => statusBar.setState('idle'), 3000);
    vscode.window.showInformationMessage(`DiffPrompt: Imported ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}.`);
  } catch (err: any) {
    statusBar.setState('error', 'import failed');
    vscode.window.showErrorMessage(`DiffPrompt: Import failed — ${err.message ?? err}`);
  }
}

async function semanticDiffCommand(statusBar: StatusBarManager): Promise<void> {
  const oldText = await vscode.window.showInputBox({
    prompt: 'Paste the OLD prompt text',
    ignoreFocusOut: true,
  });
  if (!oldText) return;
  const newText = await vscode.window.showInputBox({
    prompt: 'Paste the NEW prompt text',
    ignoreFocusOut: true,
  });
  if (!newText) return;

  statusBar.setState('active', 'computing semantic diff');
  try {
    const result = computeSemanticDiff(oldText, newText);
    const summary = describeSemanticDiff(oldText, newText);
    const doc = await vscode.workspace.openTextDocument({
      language: 'markdown',
      content: [
        `# DiffPrompt — Semantic Diff`,
        ``,
        `- **Similarity:** ${(result.similarity * 100).toFixed(1)}%`,
        `- **Significant:** ${result.isSignificant ? 'Yes' : 'No'}`,
        `- **Insertions:** ${result.insertions} chars`,
        `- **Deletions:** ${result.deletions} chars`,
        ``,
        summary,
      ].join('\n'),
    });
    await vscode.window.showTextDocument(doc, { preview: true });
    statusBar.setState('success', 'semantic diff computed');
    setTimeout(() => statusBar.setState('idle'), 3000);
  } catch (err: any) {
    statusBar.setState('error', 'semantic diff failed');
    vscode.window.showErrorMessage(`DiffPrompt: Semantic diff failed — ${err.message ?? err}`);
  }
}

async function applySuggestionCommand(statusBar: StatusBarManager): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  const workspaceFolder = getWorkspaceFolder();
  if (!workspaceFolder) {
    statusBar.setState('error', 'no workspace');
    vscode.window.showErrorMessage('DiffPrompt: No workspace folder open.');
    return;
  }

  const defaultPath = editor?.document.uri.fsPath
    ? vscode.workspace.asRelativePath(editor.document.uri)
    : undefined;

  const response = await vscode.window.showInputBox({
    prompt: 'Paste the AI response (code blocks with FILE: path headers)',
    placeHolder: '```ts\nFILE: src/example.ts\n// ...\n```',
    ignoreFocusOut: true,
  });
  if (!response) {
    return; // cancelled
  }

  const parsed = parseSuggestion(response, defaultPath);
  const validation = validateSuggestion(parsed);

  if (validation.errors.length > 0) {
    statusBar.setState('error', 'invalid suggestion');
    vscode.window.showErrorMessage(`DiffPrompt: Invalid suggestion — ${validation.errors.join('; ')}`);
    return;
  }
  if (validation.warnings.length > 0) {
    vscode.window.showWarningMessage(`DiffPrompt: ${validation.warnings.join('; ')}`);
  }

  // Constrain every edit path to the workspace before reading or writing
  for (const edit of parsed.edits) {
    try {
      resolveWorkspacePath(workspaceFolder.uri.fsPath, edit.path);
    } catch (err: any) {
      statusBar.setState('error', 'invalid path');
      vscode.window.showErrorMessage(`DiffPrompt: Refusing to apply — ${err.message ?? err}`);
      return;
    }
  }

  // Read current contents of target files
  const contents: Record<string, string> = {};
  for (const edit of parsed.edits) {
    const uri = vscode.Uri.joinPath(workspaceFolder.uri, edit.path);
    try {
      const bytes = await vscode.workspace.fs.readFile(uri);
      contents[edit.path] = Buffer.from(bytes).toString('utf8');
    } catch {
      // New file — no existing content
    }
  }

  let updated: Record<string, string>;
  try {
    updated = applySuggestionToContents(contents, parsed);
  } catch (err: any) {
    statusBar.setState('error', 'apply failed');
    vscode.window.showErrorMessage(`DiffPrompt: ${err.message ?? err}`);
    return;
  }

  // Show inline diff preview for each file and confirm
  for (const [path, newContent] of Object.entries(updated)) {
    const oldContent = contents[path] ?? '';
    const confirmed = await confirmDiffPreview({ path, oldContent, newContent });
    if (!confirmed) {
      return;
    }
  }

  // Build WorkspaceEdit
  const edit = new vscode.WorkspaceEdit();
  for (const [path, newContent] of Object.entries(updated)) {
    const uri = vscode.Uri.joinPath(workspaceFolder.uri, path);
    const old = contents[path];
    if (old === undefined) {
      continue; // new file — written directly below
    }
    let oldDoc: vscode.TextDocument | undefined;
    try {
      oldDoc = await vscode.workspace.openTextDocument(uri);
    } catch {
      oldDoc = undefined;
    }
    if (oldDoc) {
      const fullRange = new vscode.Range(
        new vscode.Position(0, 0),
        new vscode.Position(oldDoc.lineCount, 0)
      );
      edit.replace(uri, fullRange, newContent);
    }
  }

  const applied = await vscode.workspace.applyEdit(edit);
  if (!applied) {
    statusBar.setState('error', 'apply failed');
    vscode.window.showErrorMessage('DiffPrompt: Failed to apply edits.');
    return;
  }

  // Write new files directly
  for (const [path, newContent] of Object.entries(updated)) {
    if (contents[path] === undefined) {
      const uri = vscode.Uri.joinPath(workspaceFolder.uri, path);
      await vscode.workspace.fs.writeFile(uri, Buffer.from(newContent, 'utf8'));
    }
  }

  statusBar.setState('success', `applied ${parsed.edits.length} edit(s)`);
  setTimeout(() => statusBar.setState('idle'), 3000);
  vscode.window.showInformationMessage(`DiffPrompt: Applied ${parsed.edits.length} edit(s).`);
}

export function deactivate() {
  console.log('DiffPrompt is now deactivated.');
}
