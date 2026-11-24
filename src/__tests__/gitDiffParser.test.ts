/**
 * Tests for gitDiffParser
 */

import {
  parseGitDiff,
  extractFileDiff,
  getDiffSummary,
  type DiffFile,
  type DiffHunk,
  type DiffLine,
  type GitDiff,
} from '../diffprompt-core/gitDiffParser';

describe('parseGitDiff', () => {
  const simpleDiff = `diff --git a/src/hello.ts b/src/hello.ts
index abc123..def456 100644
--- a/src/hello.ts
+++ b/src/hello.ts
@@ -1,3 +1,4 @@
 console.log("Hello");
+console.log("World");
 function greet() {
   return "Hi";
 }
`;

  it('parses a simple diff with one file and one hunk', () => {
    const result = parseGitDiff(simpleDiff);

    expect(result.files).toHaveLength(1);
    expect(result.files[0].oldPath).toBe('src/hello.ts');
    expect(result.files[0].newPath).toBe('src/hello.ts');
    expect(result.files[0].isRenamed).toBe(false);
    expect(result.files[0].isBinary).toBe(false);
    expect(result.files[0].additions).toBe(1);
    expect(result.files[0].deletions).toBe(0);
    expect(result.files[0].hunks).toHaveLength(1);
    expect(result.totalAdditions).toBe(1);
    expect(result.totalDeletions).toBe(0);
  });

  it('parses a diff with additions and deletions', () => {
    const diffWithChanges = `diff --git a/src/main.ts b/src/main.ts
--- a/src/main.ts
+++ b/src/main.ts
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

    const result = parseGitDiff(diffWithChanges);

    expect(result.files).toHaveLength(1);
    expect(result.files[0].additions).toBe(2);
    expect(result.files[0].deletions).toBe(2);
    expect(result.totalAdditions).toBe(2);
    expect(result.totalDeletions).toBe(2);
  });

  it('parses a diff with multiple files', () => {
    const multiFileDiff = `diff --git a/src/file1.ts b/src/file1.ts
--- a/src/file1.ts
+++ b/src/file1.ts
@@ -1 +1,2 @@
 console.log("file1");
+console.log("added to file1");
diff --git a/src/file2.ts b/src/file2.ts
--- a/src/file2.ts
+++ b/src/file2.ts
@@ -1 +0,0 @@
-console.log("file2");
`;

    const result = parseGitDiff(multiFileDiff);

    expect(result.files).toHaveLength(2);
    expect(result.files[0].oldPath).toBe('src/file1.ts');
    expect(result.files[1].oldPath).toBe('src/file2.ts');
    expect(result.totalAdditions).toBe(1);
    expect(result.totalDeletions).toBe(1);
  });

  it('parses a diff with a renamed file', () => {
    const renamedDiff = `diff --git a/oldName.ts b/newName.ts
similarity index 100%
rename from oldName.ts
rename to newName.ts
`;

    const result = parseGitDiff(renamedDiff);

    expect(result.files).toHaveLength(1);
    expect(result.files[0].isRenamed).toBe(true);
    expect(result.files[0].oldPath).toBe('oldName.ts');
    expect(result.files[0].newPath).toBe('newName.ts');
  });

  it('parses a diff with a binary file', () => {
    const binaryDiff = `diff --git a/image.png b/image.png
Binary files a/image.png and b/image.png differ
`;

    const result = parseGitDiff(binaryDiff);

    expect(result.files).toHaveLength(1);
    expect(result.files[0].isBinary).toBe(true);
  });

  it('returns empty files array for empty diff', () => {
    const result = parseGitDiff('');

    expect(result.files).toHaveLength(0);
    expect(result.totalAdditions).toBe(0);
    expect(result.totalDeletions).toBe(0);
  });

  it('stores the raw diff', () => {
    const result = parseGitDiff(simpleDiff);
    expect(result.rawDiff).toBe(simpleDiff);
  });

  it('parses hunk headers correctly', () => {
    const result = parseGitDiff(simpleDiff);
    const hunk = result.files[0].hunks[0];

    expect(hunk.oldStart).toBe(1);
    expect(hunk.oldCount).toBe(3);
    expect(hunk.newStart).toBe(1);
    expect(hunk.newCount).toBe(4);
    expect(hunk.header).toBe('@@ -1,3 +1,4 @@');
  });

  it('parses diff lines with correct types', () => {
    const result = parseGitDiff(simpleDiff);
    const hunk = result.files[0].hunks[0];
    const lines = hunk.lines;

    expect(lines[0].type).toBe('context');
    expect(lines[0].line).toBe('console.log("Hello");');
    expect(lines[1].type).toBe('added');
    expect(lines[1].line).toBe('console.log("World");');
    expect(lines[2].type).toBe('context');
    expect(lines[2].line).toBe('function greet() {');
  });
});

describe('extractFileDiff', () => {
  it('extracts a specific file from a multi-file diff', () => {
    const multiFileDiff = `diff --git a/src/file1.ts b/src/file1.ts
--- a/src/file1.ts
+++ b/src/file1.ts
@@ -1 +1,2 @@
 console.log("file1");
+console.log("added to file1");
diff --git a/src/file2.ts b/src/file2.ts
--- a/src/file2.ts
+++ b/src/file2.ts
@@ -1 +0,0 @@
-console.log("file2");
`;

    const file1 = extractFileDiff(multiFileDiff, 'src/file1.ts');
    expect(file1).not.toBeNull();
    expect(file1!.oldPath).toBe('src/file1.ts');
    expect(file1!.additions).toBe(1);

    const file2 = extractFileDiff(multiFileDiff, 'src/file2.ts');
    expect(file2).not.toBeNull();
    expect(file2!.deletions).toBe(1);

    const missing = extractFileDiff(multiFileDiff, 'src/missing.ts');
    expect(missing).toBeNull();
  });
});

describe('getDiffSummary', () => {
  it('generates a summary for a single file diff', () => {
    const simpleDiff = `diff --git a/src/hello.ts b/src/hello.ts
--- a/src/hello.ts
+++ b/src/hello.ts
@@ -1 +1,2 @@
 console.log("hello");
+console.log("world");
`;

    const result = parseGitDiff(simpleDiff);
    const summary = getDiffSummary(result);

    expect(summary).toContain('src/hello.ts');
    expect(summary).toContain('+1');
    expect(summary).toContain('-0');
  });

  it('generates a summary for a renamed file', () => {
    const renamedDiff = `diff --git a/old.ts b/new.ts
similarity index 100%
rename from old.ts
rename to new.ts
`;

    const result = parseGitDiff(renamedDiff);
    const summary = getDiffSummary(result);

    expect(summary).toContain('old.ts → new.ts');
  });
});
