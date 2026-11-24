/**
 * Inline Diff View
 *
 * Shows a unified diff preview of a suggested file change in a read-only
 * document before applying it.
 */

import * as vscode from 'vscode';

export interface DiffPreviewOptions {
  path: string;
  oldContent: string;
  newContent: string;
}

/**
 * Compute a simple line-based unified diff between old and new content.
 */
export function computeLineDiff(oldContent: string, newContent: string): string {
  const oldLines = oldContent.split('\n');
  const newLines = newContent.split('\n');

  // Simple LCS-based diff (O(n*m), fine for typical file sizes)
  const n = oldLines.length;
  const m = newLines.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = oldLines[i] === newLines[j]
        ? dp[i + 1][j + 1] + 1
        : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const out: string[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (oldLines[i] === newLines[j]) {
      out.push(` ${oldLines[i]}`);
      i++; j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push(`-${oldLines[i]}`);
      i++;
    } else {
      out.push(`+${newLines[j]}`);
      j++;
    }
  }
  while (i < n) { out.push(`-${oldLines[i]}`); i++; }
  while (j < m) { out.push(`+${newLines[j]}`); j++; }
  return out.join('\n');
}

/**
 * Show the diff preview in a read-only document. Returns the document.
 */
export async function showDiffPreview(options: DiffPreviewOptions): Promise<vscode.TextDocument> {
  const diff = computeLineDiff(options.oldContent, options.newContent);
  const header = [
    `# DiffPrompt — Suggested changes to \`${options.path}\``,
    ``,
    `\`\`\`diff`,
    diff,
    `\`\`\``,
  ].join('\n');

  const doc = await vscode.workspace.openTextDocument({
    language: 'diff',
    content: header,
  });
  await vscode.window.showTextDocument(doc, { preview: true });
  return doc;
}

/**
 * Show a diff preview and ask the user to confirm application.
 * Returns true if the user confirmed.
 */
export async function confirmDiffPreview(options: DiffPreviewOptions): Promise<boolean> {
  await showDiffPreview(options);
  const choice = await vscode.window.showInformationMessage(
    `DiffPrompt: Apply changes to ${options.path}?`,
    { modal: true },
    'Apply'
  );
  return choice === 'Apply';
}
