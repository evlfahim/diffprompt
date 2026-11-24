/**
 * Tests for extractFileContext and generatePromptFromWorkspace
 */

import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

import {
  generatePrompt,
  generatePromptFromWorkspace,
  extractFileContext,
  readWorkspaceFile,
  type FileContentMap,
} from '../diffprompt-core/promptGenerator';
import { parseGitDiff } from '../diffprompt-core/gitDiffParser';

describe('readWorkspaceFile', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'diffprompt-test-'));
  });

  afterEach(() => {
    // Clean up temp directory
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('reads a file from the workspace', () => {
    const filePath = path.join(tmpDir, 'test.ts');
    fs.writeFileSync(filePath, 'console.log("hello");\n');

    const content = readWorkspaceFile(tmpDir, 'test.ts');
    expect(content).toBe('console.log("hello");\n');
  });

  it('returns empty string for non-existent file', () => {
    const content = readWorkspaceFile(tmpDir, 'nonexistent.ts');
    expect(content).toBe('');
  });

  it('handles nested file paths', () => {
    const nestedPath = path.join(tmpDir, 'src', 'utils', 'helper.ts');
    fs.mkdirSync(path.dirname(nestedPath), { recursive: true });
    fs.writeFileSync(nestedPath, 'export function helper() { return 42; }');

    const content = readWorkspaceFile(tmpDir, 'src/utils/helper.ts');
    expect(content).toBe('export function helper() { return 42; }');
  });

  it('handles files with special characters in content', () => {
    const filePath = path.join(tmpDir, 'special.ts');
    const content = `import { Component } from '@angular/core';

interface User {
  name: string;
  email: string;
}

function greet(user: User): string {
  return \`Hello, \${user.name}!\`;
}`;
    fs.writeFileSync(filePath, content);

    const result = readWorkspaceFile(tmpDir, 'special.ts');
    expect(result).toBe(content);
  });
});

describe('extractFileContext', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'diffprompt-test-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('extracts content for files in a diff', () => {
    // Create a file in the workspace
    const filePath = path.join(tmpDir, 'src', 'hello.ts');
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, 'console.log("hello");\nconsole.log("world");\n');

    const diff = `diff --git a/src/hello.ts b/src/hello.ts
--- a/src/hello.ts
+++ b/src/hello.ts
@@ -1 +1,2 @@
 console.log("hello");
+console.log("world");
`;

    const gitDiff = parseGitDiff(diff);
    const fileContents = extractFileContext(gitDiff, tmpDir);

    expect('src/hello.ts' in fileContents).toBe(true);
    expect(fileContents['src/hello.ts']).toContain('console.log("hello")');
    expect(fileContents['src/hello.ts']).toContain('console.log("world")');
  });

  it('skips binary files', () => {
    const diff = `diff --git a/image.png b/image.png
Binary files a/image.png and b/image.png differ
`;

    const gitDiff = parseGitDiff(diff);
    const fileContents = extractFileContext(gitDiff, tmpDir);

    expect(fileContents).toEqual({});
  });

  it('handles renamed files by reading the new path', () => {
    // Create the new file (the renamed target)
    const newPath = path.join(tmpDir, 'src', 'new.ts');
    fs.mkdirSync(path.dirname(newPath), { recursive: true });
    fs.writeFileSync(newPath, 'export const NEW = true;');

    const diff = `diff --git a/src/old.ts b/src/new.ts
similarity index 100%
rename from src/old.ts
rename to src/new.ts
`;

    const gitDiff = parseGitDiff(diff);
    const fileContents = extractFileContext(gitDiff, tmpDir);

    expect('src/new.ts' in fileContents).toBe(true);
    expect(fileContents['src/new.ts']).toContain('export const NEW');
  });

  it('returns empty map when no files exist on disk', () => {
    const diff = `diff --git a/src/missing.ts b/src/missing.ts
--- a/src/missing.ts
+++ b/src/missing.ts
@@ -1 +1 @@
-old
+new
`;

    const gitDiff = parseGitDiff(diff);
    const fileContents = extractFileContext(gitDiff, tmpDir);

    expect(fileContents).toEqual({});
  });

  it('handles multiple files in a diff', () => {
    // Create both files
    const file1Path = path.join(tmpDir, 'src', 'a.ts');
    const file2Path = path.join(tmpDir, 'src', 'b.ts');
    fs.mkdirSync(path.join(tmpDir, 'src'), { recursive: true });
    fs.writeFileSync(file1Path, 'export const A = 1;');
    fs.writeFileSync(file2Path, 'export const B = 2;');

    const diff = `diff --git a/src/a.ts b/src/a.ts
--- a/src/a.ts
+++ b/src/a.ts
@@ -1 +1 @@
-export const A = 1;
+export const A = 2;
diff --git a/src/b.ts b/src/b.ts
--- a/src/b.ts
+++ b/src/b.ts
@@ -1 +1 @@
-export const B = 2;
+export const B = 3;
`;

    const gitDiff = parseGitDiff(diff);
    const fileContents = extractFileContext(gitDiff, tmpDir);

    expect('src/a.ts' in fileContents).toBe(true);
    expect('src/b.ts' in fileContents).toBe(true);
    expect(fileContents['src/a.ts']).toContain('export const A');
    expect(fileContents['src/b.ts']).toContain('export const B');
  });

  it('handles files with no hunks (empty diff section)', () => {
    const diff = `diff --git a/src/empty.ts b/src/empty.ts
--- a/src/empty.ts
+++ b/src/empty.ts
`;

    const gitDiff = parseGitDiff(diff);
    const fileContents = extractFileContext(gitDiff, tmpDir);

    // Should not throw and should return empty map since there are no hunks
    expect(fileContents).toEqual({});
  });
});

describe('generatePromptFromWorkspace', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'diffprompt-test-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('generates a prompt with file context from workspace', () => {
    // Create a file in the workspace
    const filePath = path.join(tmpDir, 'src', 'app.ts');
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(
      filePath,
      'function greet(name: string): string {\n  return `Hello, ${name}!`;\n}\n'
    );

    const diff = `diff --git a/src/app.ts b/src/app.ts
--- a/src/app.ts
+++ b/src/app.ts
@@ -1,3 +1,3 @@
 function greet(name: string): string {
-  return \`Hello, \${name}!\`;
+  return \`Hi, \${name}!\`;
 }
`;

    const result = generatePromptFromWorkspace(diff, tmpDir);

    expect(result).toBeDefined();
    expect(result.userPrompt).toContain('File Context');
    expect(result.userPrompt).toContain('src/app.ts');
    expect(result.userPrompt).toContain('function greet');
    expect(result.userPrompt).toContain('Hi,');
  });

  it('generates a prompt without file context when file is missing', () => {
    const diff = `diff --git a/src/missing.ts b/src/missing.ts
--- a/src/missing.ts
+++ b/src/missing.ts
@@ -1 +1 @@
-old
+new
`;

    const result = generatePromptFromWorkspace(diff, tmpDir);

    expect(result).toBeDefined();
    expect(result.userPrompt).toContain('No file content available for context');
  });

  it('respects config options', () => {
    const filePath = path.join(tmpDir, 'src', 'test.ts');
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, 'const x = 1;');

    const diff = `diff --git a/src/test.ts b/src/test.ts
--- a/src/test.ts
+++ b/src/test.ts
@@ -1 +1 @@
-const x = 1;
+const x = 2;
`;

    const result = generatePromptFromWorkspace(
      diff,
      tmpDir,
      { includeFileContext: false }
    );

    expect(result.userPrompt).not.toContain('File Context');
  });

  it('includes commit message when provided', () => {
    const filePath = path.join(tmpDir, 'src', 'test.ts');
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, 'const x = 1;');

    const diff = `diff --git a/src/test.ts b/src/test.ts
--- a/src/test.ts
+++ b/src/test.ts
@@ -1 +1 @@
-const x = 1;
+const x = 2;
`;

    const result = generatePromptFromWorkspace(
      diff,
      tmpDir,
      { includeCommitMessage: true },
      'Update x to 2'
    );

    expect(result.userPrompt).toContain('Commit Message');
    expect(result.userPrompt).toContain('Update x to 2');
  });

  it('handles multiple files from workspace', () => {
    const file1Path = path.join(tmpDir, 'src', 'a.ts');
    const file2Path = path.join(tmpDir, 'src', 'b.ts');
    fs.mkdirSync(path.join(tmpDir, 'src'), { recursive: true });
    fs.writeFileSync(file1Path, 'export const A = 1;');
    fs.writeFileSync(file2Path, 'export const B = 2;');

    const diff = `diff --git a/src/a.ts b/src/a.ts
--- a/src/a.ts
+++ b/src/a.ts
@@ -1 +1 @@
-export const A = 1;
+export const A = 2;
diff --git a/src/b.ts b/src/b.ts
--- a/src/b.ts
+++ b/src/b.ts
@@ -1 +1 @@
-export const B = 2;
+export const B = 3;
`;

    const result = generatePromptFromWorkspace(diff, tmpDir);

    expect(result.userPrompt).toContain('src/a.ts');
    expect(result.userPrompt).toContain('src/b.ts');
    expect(result.userPrompt).toContain('export const A');
    expect(result.userPrompt).toContain('export const B');
  });
});

describe('extractFileContext integration with generatePrompt', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'diffprompt-test-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('end-to-end: extract then generate prompt with context', () => {
    // Create a file in the workspace
    const filePath = path.join(tmpDir, 'src', 'calculator.ts');
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(
      filePath,
      `function add(a: number, b: number): number {
  return a - b;
}

function multiply(a: number, b: number): number {
  return a * b;
}
`
    );

    const diff = `diff --git a/src/calculator.ts b/src/calculator.ts
--- a/src/calculator.ts
+++ b/src/calculator.ts
@@ -1,5 +1,5 @@
 function add(a: number, b: number): number {
-  return a - b;
+  return a + b;
 }
 
 function multiply(a: number, b: number): number {
-  return a * b;
+  return a * b; // multiply
 }
`;

    // Step 1: Parse the diff
    const gitDiff = parseGitDiff(diff);

    // Step 2: Extract file context from workspace
    const fileContents = extractFileContext(gitDiff, tmpDir);

    // Step 3: Generate prompt with the extracted context
    const result = generatePrompt(diff, {}, undefined, fileContents);

    // Verify the prompt includes file context
    expect(result.userPrompt).toContain('File Context');
    expect(result.userPrompt).toContain('src/calculator.ts');
    expect(result.userPrompt).toContain('function add');
    expect(result.userPrompt).toContain('function multiply');

    // Verify the diff summary is correct
    expect(result.diffSummary).toContain('src/calculator.ts');
    expect(result.diffSummary).toContain('+2');
    expect(result.diffSummary).toContain('-2');
  });

  it('handles workspace with partial file availability', () => {
    // Only create one of two files
    const file1Path = path.join(tmpDir, 'src', 'a.ts');
    fs.mkdirSync(path.join(tmpDir, 'src'), { recursive: true });
    fs.writeFileSync(file1Path, 'export const A = 1;');
    // file b.ts is NOT created

    const diff = `diff --git a/src/a.ts b/src/a.ts
--- a/src/a.ts
+++ b/src/a.ts
@@ -1 +1 @@
-export const A = 1;
+export const A = 2;
diff --git a/src/b.ts b/src/b.ts
--- a/src/b.ts
+++ b/src/b.ts
@@ -1 +1 @@
-export const B = 2;
+export const B = 3;
`;

    const gitDiff = parseGitDiff(diff);
    const fileContents = extractFileContext(gitDiff, tmpDir);
    const result = generatePrompt(diff, {}, undefined, fileContents);

    // File a.ts should have context
    expect(result.userPrompt).toContain('src/a.ts');
    expect(result.userPrompt).toContain('export const A');

    // File b.ts should show "no content available"
    expect(result.userPrompt).toContain('No file content available for context');
    expect(result.userPrompt).toContain('src/b.ts');
  });
});
