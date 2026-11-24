// Mock for vscode module in Jest tests

export const window = {
  showInformationMessage: jest.fn((...args: any[]) => Promise.resolve()),
  showErrorMessage: jest.fn((...args: any[]) => Promise.resolve()),
  showWarningMessage: jest.fn((...args: any[]) => Promise.resolve()),
  showQuickPick: jest.fn(() => Promise.resolve(undefined)),
  showInputBox: jest.fn(() => Promise.resolve(undefined)),
  createStatusBarItem: jest.fn(() => ({
    show: jest.fn(),
    hide: jest.fn(),
    dispose: jest.fn(),
  })),
};

export const commands = {
  registerCommand: jest.fn((name: string, callback: (...args: any[]) => any) => {
    return { dispose: jest.fn() };
  }),
};

export const workspace = {
  getConfiguration: jest.fn(() => ({
    get: jest.fn(() => undefined),
    update: jest.fn(() => Promise.resolve()),
  })),
  onDidChangeConfiguration: jest.fn(() => ({ dispose: jest.fn() })),
  workspaceFolders: jest.fn(() => null),
};

export const Uri = {
  file: jest.fn((path: string) => ({ fsPath: path })),
  joinPath: jest.fn(() => ({ fsPath: '/tmp' })),
};

export const ExtensionContext = {
  subscriptions: [] as any[],
  globalState: {
    get: jest.fn(() => undefined),
    update: jest.fn(() => Promise.resolve()),
  },
  globalStorageUri: Uri.file('/tmp/diffprompt'),
  storageUri: Uri.file('/tmp/diffprompt'),
};

export const ViewColumn = {
  Active: 1,
};

export const Disposable = {
  from: jest.fn((...items: any[]) => ({ dispose: jest.fn() })),
  combine: jest.fn((...items: any[]) => ({ dispose: jest.fn() })),
};

export const ConfigurationTarget = {
  Global: 1,
  Workspace: 2,
};

export const CancellationTokenSource = class {
  token: any = {};
  dispose = jest.fn();
};

export const EventEmitter = class {
  event = jest.fn();
  fire = jest.fn();
  dispose = jest.fn();
};

export const ProgressLocation = {
  Window: 1,
  Notification: 3,
};

export const RelativePattern = class {
  constructor(public base: any, public pattern: string) {}
};

export const FileType = {
  Unknown: 0,
  File: 1,
  Directory: 2,
  SymbolicLink: 64,
};

export const l10n = {
  t: jest.fn((...args: any[]) => args[0] || ''),
};

// Default export to match `import * as vscode from 'vscode'`
export default {
  window,
  commands,
  workspace,
  Uri,
  ExtensionContext,
  ViewColumn,
  Disposable,
  ConfigurationTarget,
  CancellationTokenSource,
  EventEmitter,
  ProgressLocation,
  RelativePattern,
  FileType,
  l10n,
};
