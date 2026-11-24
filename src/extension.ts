import * as vscode from 'vscode';
import {
  parseSuggestion,
  validateSuggestion,
  applySuggestionToContents,
  PromptTracker,
} from './diffprompt-core';
import { StatusBarManager } from './ui/statusBar';
import { showHistoryQuickPick, showHistoryEntry } from './ui/historyQuickPick';
import { showDiffPreview, confirmDiffPreview } from './ui/diffView';

export function activate(context: vscode.ExtensionContext) {
	console.log('DiffPrompt is now active!');

	const tracker = new PromptTracker({ inMemory: true });

	const statusBar = new StatusBarManager(() => {
		void showHistoryCommand();
	});
	context.subscriptions.push(statusBar);

	// Register hello world command
	const helloWorldDisposable = vscode.commands.registerCommand('diffprompt.helloWorld', () => {
		vscode.window.showInformationMessage('Hello from DiffPrompt! 🚀');
	});
	context.subscriptions.push(helloWorldDisposable);

	// Register generate prompt command (placeholder)
	const generatePromptDisposable = vscode.commands.registerCommand('diffprompt.generatePrompt', async () => {
		statusBar.setState('active', 'generating prompt');
		try {
			vscode.window.showInformationMessage('Generate Prompt from Diff - coming soon!');
			statusBar.setState('success', 'prompt generated');
		} finally {
			setTimeout(() => statusBar.setState('idle'), 2000);
		}
	});
	context.subscriptions.push(generatePromptDisposable);

	// Register apply suggestion command
	const applySuggestionDisposable = vscode.commands.registerCommand('diffprompt.applySuggestion', async () => {
		await applySuggestionCommand(statusBar);
	});
	context.subscriptions.push(applySuggestionDisposable);

	// Register show history command
	const showHistoryDisposable = vscode.commands.registerCommand('diffprompt.showHistory', async () => {
		await showHistoryCommand();
	});
	context.subscriptions.push(showHistoryDisposable);

	// Register export history command (placeholder)
	const exportHistoryDisposable = vscode.commands.registerCommand('diffprompt.exportHistory', async () => {
		vscode.window.showInformationMessage('Export Prompt History - coming soon!');
	});
	context.subscriptions.push(exportHistoryDisposable);

	// Register import history command (placeholder)
	const importHistoryDisposable = vscode.commands.registerCommand('diffprompt.importHistory', async () => {
		vscode.window.showInformationMessage('Import Prompt History - coming soon!');
	});
	context.subscriptions.push(importHistoryDisposable);

	// Register semantic diff command (placeholder)
	const semanticDiffDisposable = vscode.commands.registerCommand('diffprompt.semanticDiff', async () => {
		vscode.window.showInformationMessage('Semantic Diff for Prompts - coming soon!');
	});
	context.subscriptions.push(semanticDiffDisposable);

	// Show welcome message
	vscode.window.showInformationMessage('Welcome to DiffPrompt! Use Ctrl+Shift+P and search for "DiffPrompt" to get started.');

	async function showHistoryCommand(): Promise<void> {
		const entry = await showHistoryQuickPick({ tracker });
		if (entry) {
			await showHistoryEntry(entry);
		}
	}
}

async function applySuggestionCommand(statusBar: StatusBarManager): Promise<void> {
	const editor = vscode.window.activeTextEditor;
	const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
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
