import {
  parseSuggestion,
  validateSuggestion,
  applyEditToContent,
  applySuggestionToContents,
} from '../diffprompt-core/applySuggestion';

describe('parseSuggestion', () => {
  it('parses a fenced block with FILE header', () => {
    const res = parseSuggestion('FILE: src/a.ts\n```ts\nconst x = 1;\n```');
    expect(res.edits).toHaveLength(1);
    expect(res.edits[0].path).toBe('src/a.ts');
    expect(res.edits[0].newText).toBe('const x = 1;');
  });

  it('parses path from comment inside block', () => {
    const res = parseSuggestion('```ts\n// path: src/b.ts\nconst y = 2;\n```');
    expect(res.edits[0].path).toBe('src/b.ts');
    expect(res.edits[0].newText).toBe('const y = 2;');
  });

  it('uses defaultPath when no path given', () => {
    const res = parseSuggestion('```ts\nconst z = 3;\n```', 'src/default.ts');
    expect(res.edits[0].path).toBe('src/default.ts');
  });

  it('parses multiple blocks', () => {
    const res = parseSuggestion('FILE: a.ts\n```ts\nA\n```\nFILE: b.ts\n```ts\nB\n```');
    expect(res.edits).toHaveLength(2);
    expect(res.edits[0].path).toBe('a.ts');
    expect(res.edits[1].path).toBe('b.ts');
  });

  it('warns and skips blocks with no path and no default', () => {
    const res = parseSuggestion('```ts\nconst x = 1;\n```');
    expect(res.edits).toHaveLength(0);
    expect(res.warnings.length).toBeGreaterThan(0);
  });

  it('falls back to whole response as file content with defaultPath', () => {
    const res = parseSuggestion('const x = 1;', 'src/c.ts');
    expect(res.edits).toHaveLength(1);
    expect(res.edits[0].path).toBe('src/c.ts');
  });

  it('handles empty response', () => {
    const res = parseSuggestion('');
    expect(res.edits).toHaveLength(0);
    expect(res.warnings).toContain('Empty response');
  });
});

describe('validateSuggestion', () => {
  it('accepts valid suggestion', () => {
    const parsed = parseSuggestion('FILE: a.ts\n```ts\nconst x = 1;\n```');
    const v = validateSuggestion(parsed);
    expect(v.valid).toBe(true);
    expect(v.errors).toHaveLength(0);
  });

  it('rejects absolute paths', () => {
    const v = validateSuggestion({ edits: [{ path: '/etc/passwd', newText: 'x' }], raw: '', warnings: [] });
    expect(v.valid).toBe(false);
    expect(v.errors.some(e => e.includes('relative'))).toBe(true);
  });

  it('rejects parent traversal', () => {
    const v = validateSuggestion({ edits: [{ path: '../evil.ts', newText: 'x' }], raw: '', warnings: [] });
    expect(v.valid).toBe(false);
  });

  it('rejects empty content', () => {
    const v = validateSuggestion({ edits: [{ path: 'a.ts', newText: '  ' }], raw: '', warnings: [] });
    expect(v.valid).toBe(false);
  });

  it('warns on duplicate paths', () => {
    const v = validateSuggestion({
      edits: [{ path: 'a.ts', newText: 'x' }, { path: 'a.ts', newText: 'y' }],
      raw: '', warnings: [],
    });
    expect(v.valid).toBe(true);
    expect(v.warnings.some(w => w.includes('Duplicate'))).toBe(true);
  });

  it('rejects empty edits list', () => {
    const v = validateSuggestion({ edits: [], raw: '', warnings: [] });
    expect(v.valid).toBe(false);
  });
});

describe('applyEditToContent', () => {
  it('replaces oldText when provided', () => {
    expect(applyEditToContent('hello world', { path: 'a', oldText: 'world', newText: 'there' })).toBe('hello there');
  });

  it('throws when oldText missing', () => {
    expect(() => applyEditToContent('hello', { path: 'a', oldText: 'xyz', newText: 'y' })).toThrow();
  });

  it('replaces whole content when no oldText', () => {
    expect(applyEditToContent('old', { path: 'a', newText: 'new' })).toBe('new');
  });
});

describe('applySuggestionToContents', () => {
  it('applies edits to existing files', () => {
    const parsed = { edits: [{ path: 'a.ts', newText: 'new content' }], raw: '', warnings: [] };
    const out = applySuggestionToContents({ 'a.ts': 'old' }, parsed);
    expect(out['a.ts']).toBe('new content');
  });

  it('creates new files', () => {
    const parsed = { edits: [{ path: 'new.ts', newText: 'content' }], raw: '', warnings: [] };
    const out = applySuggestionToContents({}, parsed);
    expect(out['new.ts']).toBe('content');
  });

  it('throws on oldText mismatch', () => {
    const parsed = { edits: [{ path: 'a.ts', oldText: 'missing', newText: 'x' }], raw: '', warnings: [] };
    expect(() => applySuggestionToContents({ 'a.ts': 'content' }, parsed)).toThrow();
  });
});

describe('resolveWorkspacePath', () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const { resolveWorkspacePath } = require('../diffprompt-core/applySuggestion');

  let ws: string;
  beforeEach(() => {
    ws = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-ws-'));
  });
  afterEach(() => {
    fs.rmSync(ws, { recursive: true, force: true });
  });

  it('resolves a normal relative path', () => {
    const t = resolveWorkspacePath(ws, 'src/a.ts');
    expect(t).toBe(path.join(ws, 'src', 'a.ts'));
  });

  it('rejects absolute paths', () => {
    expect(() => resolveWorkspacePath(ws, '/etc/passwd')).toThrow(/relative/);
    expect(() => resolveWorkspacePath(ws, 'C:\\\\evil.ts')).toThrow(/relative/);
  });

  it('rejects parent traversal', () => {
    expect(() => resolveWorkspacePath(ws, '../evil.ts')).toThrow(/\.\./);
    expect(() => resolveWorkspacePath(ws, 'a/../../evil.ts')).toThrow(/\.\./);
  });

  it('rejects empty paths', () => {
    expect(() => resolveWorkspacePath(ws, '')).toThrow(/empty/);
  });

  it('rejects symlink escape', () => {
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-out-'));
    try {
      fs.symlinkSync(outside, path.join(ws, 'link'));
      expect(() => resolveWorkspacePath(ws, 'link/evil.ts')).toThrow(/escapes/);
    } finally {
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
});
