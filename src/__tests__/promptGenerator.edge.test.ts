/**
 * Edge-case tests for promptGenerator
 */
import {
  generatePrompt,
  generateStructuredPrompt,
  generateMinimalPrompt,
  generateDetailedPrompt,
  extractFileContext,
  extractFileContextForPath,
  readWorkspaceFile,
} from '../diffprompt-core/promptGenerator';
import { parseGitDiff } from '../diffprompt-core/gitDiffParser';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const sampleDiff = `diff --git a/src/a.ts b/src/a.ts
--- a/src/a.ts
+++ b/src/a.ts
@@ -1,2 +1,2 @@
-old line
+new line
 context
`;

describe('generatePrompt edge cases', () => {
  it('handles empty diff', () => {
    const result = generatePrompt('');
    expect(result.gitDiff.files).toHaveLength(0);
    expect(result.diffSummary).toBe('');
    expect(result.prompt).toContain(result.systemPrompt);
  });

  it('omits commit message section when includeCommitMessage is false', () => {
    const result = generatePrompt(sampleDiff, { includeCommitMessage: false }, 'my commit');
    expect(result.prompt).not.toContain('my commit');
  });

  it('omits commit message section when no message provided', () => {
    const result = generatePrompt(sampleDiff, { includeCommitMessage: true });
    expect(result.prompt).not.toContain('my commit');
  });

  it('omits file context section when includeFileContext is false', () => {
    const result = generatePrompt(sampleDiff, { includeFileContext: false }, undefined, { 'src/a.ts': 'content' });
    expect(result.prompt).not.toContain('## File Context');
  });

  it('handles file contents for renamed files', () => {
    const diff = `diff --git a/old.ts b/new.ts
--- a/old.ts
+++ b/new.ts
@@ -1 +1 @@
-a
+b
`;
    const result = generatePrompt(diff, {}, undefined, { 'new.ts': 'new content', 'old.ts': 'new content' });
    expect(result.prompt).toContain('new content');
  });

  it('handles binary file gracefully', () => {
    const diff = `diff --git a/img.png b/img.png
Binary files a/img.png and b/img.png differ
`;
    const result = generatePrompt(diff, {}, undefined, {});
    expect(result.gitDiff.files[0].isBinary).toBe(true);
  });

  it('respects custom language for highlighting', () => {
    const result = generatePrompt(sampleDiff, { language: 'python' });
    expect(result.config.language).toBe('python');
  });

  it('stores resolved config with defaults', () => {
    const result = generatePrompt(sampleDiff);
    expect(result.config.includeFileContext).toBe(true);
    expect(result.config.maxContextLines).toBe(50);
    expect(result.config.includeCommitMessage).toBe(false);
  });

  it('generates a timestamp', () => {
    const before = new Date();
    const result = generatePrompt(sampleDiff);
    expect(result.timestamp.getTime()).toBeGreaterThanOrEqual(before.getTime());
  });
});

describe('generateStructuredPrompt / minimal / detailed', () => {
  it('generateStructuredPrompt delegates to generatePrompt', () => {
    const result = generateStructuredPrompt(sampleDiff, { 'src/a.ts': 'content' });
    expect(result.prompt).toContain('## File Context');
  });

  it('generateMinimalPrompt excludes file context', () => {
    const result = generateMinimalPrompt(sampleDiff);
    expect(result.config.includeFileContext).toBe(false);
    expect(result.prompt).not.toContain('## File Context');
  });

  it('generateDetailedPrompt includes commit message and context', () => {
    const result = generateDetailedPrompt(sampleDiff, 'my commit', { 'src/a.ts': 'content' });
    expect(result.prompt).toContain('my commit');
    expect(result.config.maxContextLines).toBe(100);
  });
});

describe('extractFileContext edge cases', () => {
  let tmpDir: string;
  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'diffprompt-edge-'));
  });
  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('skips binary files', () => {
    const diff = parseGitDiff(`diff --git a/img.png b/img.png
Binary files a/img.png and b/img.png differ
`);
    expect(extractFileContext(diff, tmpDir)).toEqual({});
  });

  it('falls back to old path when new path missing', () => {
    fs.writeFileSync(path.join(tmpDir, 'old.ts'), 'old content');
    const diff = parseGitDiff(`diff --git a/old.ts b/new.ts
--- a/old.ts
+++ b/new.ts
@@ -1 +1 @@
-a
+b
`);
    const result = extractFileContext(diff, tmpDir);
    expect(result['new.ts']).toBe('old content');
  });

  it('returns empty map when file missing', () => {
    const diff = parseGitDiff(`diff --git a/missing.ts b/missing.ts
--- a/missing.ts
+++ b/missing.ts
@@ -1 +1 @@
-a
+b
`);
    expect(extractFileContext(diff, tmpDir)).toEqual({});
  });

  it('extractFileContextForPath returns content or empty string', () => {
    fs.writeFileSync(path.join(tmpDir, 'f.ts'), 'hello');
    expect(extractFileContextForPath(tmpDir, 'f.ts')).toBe('hello');
    expect(extractFileContextForPath(tmpDir, 'nope.ts')).toBe('');
  });

  it('readWorkspaceFile returns empty string for missing file', () => {
    expect(readWorkspaceFile(tmpDir, 'nope.ts')).toBe('');
  });
});

describe('maxContextLines validation', () => {
  it('rejects NaN', () => {
    expect(() => generatePrompt(sampleDiff, { maxContextLines: NaN })).toThrow(/maxContextLines/);
  });
  it('rejects non-finite', () => {
    expect(() => generatePrompt(sampleDiff, { maxContextLines: Infinity })).toThrow(/maxContextLines/);
  });
  it('rejects negative', () => {
    expect(() => generatePrompt(sampleDiff, { maxContextLines: -1 })).toThrow(/maxContextLines/);
  });
  it('rejects non-integer', () => {
    expect(() => generatePrompt(sampleDiff, { maxContextLines: 1.5 })).toThrow(/maxContextLines/);
  });
  it('rejects non-number', () => {
    expect(() => generatePrompt(sampleDiff, { maxContextLines: 'abc' as any })).toThrow(/maxContextLines/);
  });
  it('accepts zero', () => {
    const r = generatePrompt(sampleDiff, { maxContextLines: 0 });
    expect(r.config.maxContextLines).toBe(0);
  });
});
