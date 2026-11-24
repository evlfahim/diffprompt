/**
 * Status Bar Manager
 *
 * Manages the DiffPrompt status bar item: shows idle/active/error state
 * and opens the prompt history quick pick on click.
 */

import * as vscode from 'vscode';

export type StatusState = 'idle' | 'active' | 'error' | 'success';

export class StatusBarManager {
  private item: vscode.StatusBarItem;

  constructor(
    private readonly onClick: () => void,
    private readonly initialText = '$(diff-added) DiffPrompt'
  ) {
    // onClick is retained for API compatibility; the item is wired to the
    // diffprompt.showHistory command via `command`.
    void this.onClick;
    this.item = vscode.window.createStatusBarItem();
    this.item.text = initialText;
    this.item.tooltip = 'DiffPrompt — click to open prompt history';
    this.item.command = 'diffprompt.showHistory';
    this.item.show();
  }

  setState(state: StatusState, detail?: string): void {
    switch (state) {
      case 'idle':
        this.item.text = '$(diff-added) DiffPrompt';
        this.item.color = undefined;
        break;
      case 'active':
        this.item.text = '$(sync~spin) DiffPrompt';
        this.item.color = undefined;
        break;
      case 'success':
        this.item.text = '$(check) DiffPrompt';
        this.item.color = undefined;
        break;
      case 'error':
        this.item.text = '$(error) DiffPrompt';
        this.item.color = new vscode.ThemeColor('statusBarItem.errorForeground');
        break;
    }
    this.item.tooltip = detail
      ? `DiffPrompt — ${detail}`
      : 'DiffPrompt — click to open prompt history';
  }

  setCount(count: number): void {
    this.item.text = `$(diff-added) DiffPrompt (${count})`;
  }

  show(): void {
    this.item.show();
  }

  hide(): void {
    this.item.hide();
  }

  dispose(): void {
    this.item.dispose();
  }
}
