/**
 * Edge-case tests for gitDiffParser
 */
import {
  parseGitDiff,
  extractFileDiff,
  getDiffSummary,
} from '../diffprompt-core/gitDiffParser';

describe('parseGitDiff edge cases', () => {
  it('handles "No newline at end of file" marker', () => {
    const diff = `diff --git a/f.ts b/f.ts
--- a/f.ts
+++ b/f.ts
@@ -1 +1 @@
-old
\\ No newline at end of file
+new
\\ No newline at end of file
`;
    const result = parseGitDiff(diff);
    expect(result.files).toHaveLength(1);
    expect(result.files[0].additions).toBe(1);
    expect(result.files[0].deletions).toBe(1);
    // marker lines must not be counted as diff lines
    const hunk = result.files[0].hunks[0];
    expect(hunk.lines.every(l => !l.line.includes('No newline'))).toBe(true);
  });

  it('parses multiple hunks in one file', () => {
    const diff = `diff --git a/f.ts b/f.ts
--- a/f.ts
+++ b/f.ts
@@ -1,2 +1,2 @@
-a
+b
 context
@@ -10,2 +10,2 @@
-c
+d
`;
    const result = parseGitDiff(diff);
    expect(result.files[0].hunks).toHaveLength(2);
    expect(result.files[0].hunks[0].oldStart).toBe(1);
    expect(result.files[0].hunks[1].oldStart).toBe(10);
    expect(result.files[0].additions).toBe(2);
    expect(result.files[0].deletions).toBe(2);
  });

  it('handles hunk header without counts (defaults to 1)', () => {
    const diff = `diff --git a/f.ts b/f.ts
--- a/f.ts
+++ b/f.ts
@@ -5 +5 @@
-old
+new
`;
    const result = parseGitDiff(diff);
    expect(result.files[0].hunks[0].oldCount).toBe(1);
    expect(result.files[0].hunks[0].newCount).toBe(1);
  });

  it('handles rename with rename from/to lines', () => {
    const diff = `diff --git a/old.ts b/new.ts
similarity index 90%
rename from old.ts
rename to new.ts
--- a/old.ts
+++ b/new.ts
@@ -1 +1 @@
-a
+b
`;
    const result = parseGitDiff(diff);
    expect(result.files[0].isRenamed).toBe(true);
    expect(result.files[0].oldPath).toBe('old.ts');
    expect(result.files[0].newPath).toBe('new.ts');
  });

  it('handles new file (no --- line)', () => {
    const diff = `diff --git a/new.ts b/new.ts
new file mode 100644
--- /dev/null
+++ b/new.ts
@@ -0,0 +1,2 @@
+line1
+line2
`;
    const result = parseGitDiff(diff);
    expect(result.files).toHaveLength(1);
    expect(result.files[0].additions).toBe(2);
  });

  it('handles deleted file', () => {
    const diff = `diff --git a/gone.ts b/gone.ts
deleted file mode 100644
--- a/gone.ts
+++ /dev/null
@@ -1,2 +0,0 @@
-line1
-line2
`;
    const result = parseGitDiff(diff);
    expect(result.files[0].deletions).toBe(2);
    expect(result.files[0].additions).toBe(0);
  });

  it('returns empty files for whitespace-only diff', () => {
    const result = parseGitDiff('   \n\n');
    expect(result.files).toHaveLength(0);
    expect(result.totalAdditions).toBe(0);
  });

  it('counts totals across multiple files', () => {
    const diff = `diff --git a/a.ts b/a.ts
--- a/a.ts
+++ b/a.ts
@@ -1 +1 @@
-x
+y
diff --git a/b.ts b/b.ts
--- a/b.ts
+++ b/b.ts
@@ -1 +1 @@
-p
+q
+r
`;
    const result = parseGitDiff(diff);
    expect(result.totalAdditions).toBe(3);
    expect(result.totalDeletions).toBe(2);
  });
});

describe('extractFileDiff edge cases', () => {
  it('matches by new path for renamed files', () => {
    const diff = `diff --git a/old.ts b/new.ts
--- a/old.ts
+++ b/new.ts
@@ -1 +1 @@
-a
+b
`;
    expect(extractFileDiff(diff, 'new.ts')).not.toBeNull();
    expect(extractFileDiff(diff, 'old.ts')).not.toBeNull();
  });

  it('returns null for unknown path', () => {
    const diff = `diff --git a/a.ts b/a.ts
--- a/a.ts
+++ b/a.ts
@@ -1 +1 @@
-x
+y
`;
    expect(extractFileDiff(diff, 'nope.ts')).toBeNull();
  });
});

describe('getDiffSummary edge cases', () => {
  it('returns empty string for empty diff', () => {
    const result = parseGitDiff('');
    expect(getDiffSummary(result)).toBe('');
  });

  it('pluralizes hunks correctly', () => {
    const diff = `diff --git a/a.ts b/a.ts
--- a/a.ts
+++ b/a.ts
@@ -1 +1 @@
-x
+y
@@ -5 +5 @@
-p
+q
`;
    const result = parseGitDiff(diff);
    expect(getDiffSummary(result)).toContain('2 hunks');
  });
});
