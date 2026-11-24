/**
 * Prompt History Quick Pick
 *
 * Quick pick menu listing stored prompt/response pairs from the tracker.
 */

import * as vscode from 'vscode';
import { PromptTracker, StoredPromptResponse } from '../diffprompt-core';

export interface HistoryQuickPickOptions {
  tracker: PromptTracker;
  onSelect?: (entry: StoredPromptResponse) => void;
}

export async function showHistoryQuickPick(options: HistoryQuickPickOptions): Promise<StoredPromptResponse | undefined> {
  const { tracker, onSelect } = options;
  let entries: StoredPromptResponse[];
  try {
    entries = tracker.getAll();
  } catch (err: any) {
    vscode.window.showErrorMessage(`DiffPrompt: Failed to load history — ${err.message ?? err}`);
    return undefined;
  }

  if (entries.length === 0) {
    vscode.window.showInformationMessage('DiffPrompt: No prompt history yet.');
    return undefined;
  }

  // Most recent first
  entries.sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1));

  const items = entries.map((e) => ({
    label: e.filePath || '(unknown file)',
    description: e.model || '',
    detail: `${e.timestamp} — ${e.diffSummary || 'no summary'}`,
    entry: e,
  }));

  const picked = await vscode.window.showQuickPick(items, {
    placeHolder: 'Select a prompt/response pair from history',
    matchOnDescription: true,
    matchOnDetail: true,
  });

  if (!picked) {
    return undefined;
  }

  if (onSelect) {
    onSelect(picked.entry);
  }
  return picked.entry;
}

/**
 * Show the full prompt/response for a history entry in a new document.
 */
export async function showHistoryEntry(entry: StoredPromptResponse): Promise<void> {
  const doc = await vscode.workspace.openTextDocument({
    language: 'markdown',
    content: [
      `# DiffPrompt History Entry`,
      ``,
      `- **ID:** ${entry.id}`,
      `- **File:** ${entry.filePath}`,
      `- **Git hash:** ${entry.gitHash}`,
      `- **Model:** ${entry.model}`,
      `- **Timestamp:** ${entry.timestamp}`,
      `- **Summary:** ${entry.diffSummary}`,
      ``,
      `## System Prompt`,
      ``,
      entry.systemPrompt,
      ``,
      `## User Prompt`,
      ``,
      entry.userPrompt,
      ``,
      `## Response`,
      ``,
      entry.response || '_(pending — no response yet)_',
    ].join('\n'),
  });
  await vscode.window.showTextDocument(doc, { preview: true });
}
