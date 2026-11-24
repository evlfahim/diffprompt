import * as vscode from 'vscode';

export function activate(context: vscode.ExtensionContext) {
	console.log('DiffPrompt is now active!');

	// Register hello world command
	const helloWorldDisposable = vscode.commands.registerCommand('diffprompt.helloWorld', () => {
		vscode.window.showInformationMessage('Hello from DiffPrompt! 🚀');
	});

	context.subscriptions.push(helloWorldDisposable);

	// Register generate prompt command (placeholder)
	const generatePromptDisposable = vscode.commands.registerCommand('diffprompt.generatePrompt', async () => {
		vscode.window.showInformationMessage('Generate Prompt from Diff - coming soon!');
	});
	context.subscriptions.push(generatePromptDisposable);

	// Register apply suggestion command (placeholder)
	const applySuggestionDisposable = vscode.commands.registerCommand('diffprompt.applySuggestion', async () => {
		vscode.window.showInformationMessage('Apply Suggestion - coming soon!');
	});
	context.subscriptions.push(applySuggestionDisposable);

	// Register show history command (placeholder)
	const showHistoryDisposable = vscode.commands.registerCommand('diffprompt.showHistory', async () => {
		vscode.window.showInformationMessage('Show Prompt History - coming soon!');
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
}

export function deactivate() {
	console.log('DiffPrompt is now deactivated.');
}
