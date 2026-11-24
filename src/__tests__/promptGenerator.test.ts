/**
 * Tests for promptGenerator
 */

import {
  generatePrompt,
  generateMinimalPrompt,
  generateDetailedPrompt,
  generateStructuredPrompt,
  type PromptConfig,
  type GeneratedPrompt,
  type FileContentMap,
} from '../diffprompt-core/promptGenerator';

const sampleDiff = `diff --git a/src/hello.ts b/src/hello.ts
--- a/src/hello.ts
+++ b/src/hello.ts
@@ -1 +1,2 @@
 console.log("hello");
+console.log("world");
`;

describe('generatePrompt', () => {
  it('generates a prompt with default config', () => {
    const result = generatePrompt(sampleDiff);

    expect(result).toBeDefined();
    expect(result.prompt).toContain('You are a helpful coding assistant');
    expect(result.userPrompt).toContain('Git Diff Analysis Request');
    expect(result.gitDiff.files).toHaveLength(1);
    expect(result.config.includeFileContext).toBe(true);
  });

  it('uses custom system prompt', () => {
    const config: PromptConfig = {
      systemPrompt: 'Custom system prompt',
    };

    const result = generatePrompt(sampleDiff, config);

    expect(result.systemPrompt).toBe('Custom system prompt');
    expect(result.prompt).toContain('Custom system prompt');
  });

  it('respects includeFileContext option', () => {
    const config: PromptConfig = {
      includeFileContext: false,
    };

    const result = generatePrompt(sampleDiff, config);

    expect(result.userPrompt).not.toContain('File Context');
  });

  it('respects includeCommitMessage option', () => {
    const config: PromptConfig = {
      includeCommitMessage: true,
    };

    const result = generatePrompt(sampleDiff, config, 'Fix bug in hello');

    expect(result.userPrompt).toContain('Commit Message');
    expect(result.userPrompt).toContain('Fix bug in hello');
  });

  it('stores the timestamp', () => {
    const result = generatePrompt(sampleDiff);

    expect(result.timestamp).toBeInstanceOf(Date);
  });

  it('stores the diff summary', () => {
    const result = generatePrompt(sampleDiff);

    expect(result.diffSummary).toContain('src/hello.ts');
    expect(result.diffSummary).toContain('+1');
  });

  it('stores the git diff', () => {
    const result = generatePrompt(sampleDiff);

    expect(result.gitDiff.rawDiff).toBe(sampleDiff);
  });

  it('stores the config used', () => {
    const config: PromptConfig = {
      systemPrompt: 'Test system',
      includeFileContext: false,
    };

    const result = generatePrompt(sampleDiff, config);

    expect(result.config.systemPrompt).toBe('Test system');
    expect(result.config.includeFileContext).toBe(false);
  });

  it('uses custom language for syntax highlighting', () => {
    const config: PromptConfig = {
      language: 'python',
    };

    const result = generatePrompt(sampleDiff, config);

    expect(result.userPrompt).toContain('```python');
  });

  it('includes file context when fileContents provided', () => {
    const fileContents: FileContentMap = {
      'src/hello.ts': 'console.log("hello");\nconsole.log("world");\n',
    };

    const result = generatePrompt(sampleDiff, {}, undefined, fileContents);

    expect(result.userPrompt).toContain('File Context');
    expect(result.userPrompt).toContain('src/hello.ts');
    expect(result.userPrompt).toContain('console.log("hello")');
  });

  it('shows placeholder when no file content available', () => {
    const result = generatePrompt(sampleDiff, {}, undefined, {});

    expect(result.userPrompt).toContain('No file content available for context');
  });

  it('handles renamed files in context', () => {
    const renamedDiff = `diff --git a/src/old.ts b/src/new.ts
--- a/src/old.ts
+++ b/src/new.ts
@@ -1 +1 @@
-old content
+new content
`;
    const fileContents: FileContentMap = {
      'src/old.ts': 'old content\n',
      'src/new.ts': 'new content\n',
    };

    const result = generatePrompt(renamedDiff, {}, undefined, fileContents);

    expect(result.userPrompt).toContain('src/old.ts → src/new.ts');
  });

  it('handles binary files gracefully', () => {
    const binaryDiff = `diff --git a/image.png b/image.png
Binary files a/image.png and b/image.png differ
`;
    const result = generatePrompt(binaryDiff);

    expect(result.userPrompt).toContain('Binary file changed');
  });

  it('handles multiple files in diff', () => {
    const multiDiff = `diff --git a/src/a.ts b/src/a.ts
--- a/src/a.ts
+++ b/src/a.ts
@@ -1 +1 @@
-old a
+new a
diff --git a/src/b.ts b/src/b.ts
--- a/src/b.ts
+++ b/src/b.ts
@@ -1 +1 @@
-old b
+new b
`;
    const result = generatePrompt(multiDiff);

    expect(result.userPrompt).toContain('src/a.ts');
    expect(result.userPrompt).toContain('src/b.ts');
  });
});

describe('generateMinimalPrompt', () => {
  it('generates a minimal prompt without file context', () => {
    const sampleDiff = `diff --git a/src/test.ts b/src/test.ts
--- a/src/test.ts
+++ b/src/test.ts
@@ -1 +1,2 @@
 console.log("test");
+console.log("added");
`;

    const result = generateMinimalPrompt(sampleDiff);

    expect(result.userPrompt).not.toContain('File Context');
    expect(result.userPrompt).not.toContain('Commit Message');
  });
});

describe('generateDetailedPrompt', () => {
  it('generates a detailed prompt with full context', () => {
    const sampleDiff = `diff --git a/src/test.ts b/src/test.ts
--- a/src/test.ts
+++ b/src/test.ts
@@ -1 +1,2 @@
 console.log("test");
+console.log("added");
`;

    const result = generateDetailedPrompt(sampleDiff, 'Add logging');

    expect(result.userPrompt).toContain('File Context');
    expect(result.userPrompt).toContain('Commit Message');
    expect(result.userPrompt).toContain('Add logging');
  });

  it('generates detailed prompt with file content', () => {
    const sampleDiff = `diff --git a/src/test.ts b/src/test.ts
--- a/src/test.ts
+++ b/src/test.ts
@@ -1 +1,2 @@
 console.log("test");
+console.log("added");
`;
    const fileContents: FileContentMap = {
      'src/test.ts': 'console.log("test");\nconsole.log("added");\n',
    };

    const result = generateDetailedPrompt(sampleDiff, 'Add logging', fileContents);

    expect(result.userPrompt).toContain('File Context');
    expect(result.userPrompt).toContain('console.log("test")');
    expect(result.userPrompt).toContain('console.log("added")');
  });
});

describe('template rendering', () => {
  it('renders template with variables', () => {
    const config: PromptConfig = {
      userPromptTemplate: 'Hello {{name}}!',
    };

    const result = generatePrompt(
      `diff --git a/src/test.ts b/src/test.ts
--- a/src/test.ts
+++ b/src/test.ts
@@ -1 +1 @@
-old
+new
`,
      config
    );

    expect(result.userPrompt).toContain('Hello ...!');
  });

  it('handles conditional blocks', () => {
    const config: PromptConfig = {
      userPromptTemplate: 'Before{{#if includeFileContext}}[context]{{/if}}After',
      includeFileContext: true,
    };

    const result = generatePrompt(
      `diff --git a/src/test.ts b/src/test.ts
--- a/src/test.ts
+++ b/src/test.ts
@@ -1 +1 @@
-old
+new
`,
      config
    );

    expect(result.userPrompt).toContain('[context]');
  });

  it('hides conditional block when false', () => {
    const config: PromptConfig = {
      userPromptTemplate: 'Before{{#if includeFileContext}}[context]{{/if}}After',
      includeFileContext: false,
    };

    const result = generatePrompt(
      `diff --git a/src/test.ts b/src/test.ts
--- a/src/test.ts
+++ b/src/test.ts
@@ -1 +1 @@
-old
+new
`,
      config
    );

    expect(result.userPrompt).toContain('Before');
    expect(result.userPrompt).toContain('After');
    expect(result.userPrompt).not.toContain('[context]');
  });

  it('renders custom template with all variables', () => {
    const config: PromptConfig = {
      userPromptTemplate:
        '# Analysis\n\n## Summary\n{{diffs}}\n\n{{#if includeFileContext}}## Context\n{{fileContext}}\n{{/if}}',
      includeFileContext: true,
    };

    const fileContents: FileContentMap = {
      'src/test.ts': 'line1\nline2\n',
    };

    const result = generatePrompt(
      `diff --git a/src/test.ts b/src/test.ts
--- a/src/test.ts
+++ b/src/test.ts
@@ -1 +1 @@
-old
+new
`,
      config,
      undefined,
      fileContents
    );

    expect(result.userPrompt).toContain('# Analysis');
    expect(result.userPrompt).toContain('## Context');
    expect(result.userPrompt).toContain('line1');
  });
});

describe('file context extraction', () => {
  it('highlights changed lines with > prefix', () => {
    const fileContents: FileContentMap = {
      'src/test.ts': 'line 1\nline 2 changed\nline 3\n',
    };

    const result = generatePrompt(
      `diff --git a/src/test.ts b/src/test.ts
--- a/src/test.ts
+++ b/src/test.ts
@@ -1,3 +1,3 @@
 line 1
-line 2
+line 2 changed
 line 3
`,
      {},
      undefined,
      fileContents
    );

    expect(result.userPrompt).toContain('> 2: line 2 changed');
  });

  it('shows unmodified lines with space prefix', () => {
    const fileContents: FileContentMap = {
      'src/test.ts': 'line 1\nline 2\nline 3\n',
    };

    const result = generatePrompt(
      `diff --git a/src/test.ts b/src/test.ts
--- a/src/test.ts
+++ b/src/test.ts
@@ -1,3 +1,3 @@
 line 1
-line 2
+line 2 changed
 line 3
`,
      {},
      undefined,
      fileContents
    );

    // Line 1 is unmodified (context), shown with space prefix
    expect(result.userPrompt).toContain('  1: line 1');
    // Line 4 is the empty string after trailing newline, also unmodified
    expect(result.userPrompt).toContain('  4:');
  });

  it('merges overlapping context ranges', () => {
    const fileContents: FileContentMap = {
      'src/test.ts':
        'line 1\nline 2\nline 3\nline 4\nline 5\nline 6\nline 7\nline 8\nline 9\nline 10\n',
    };

    const result = generatePrompt(
      `diff --git a/src/test.ts b/src/test.ts
--- a/src/test.ts
+++ b/src/test.ts
@@ -1,10 +1,10 @@
 line 1
-line 2
+modified 2
 line 3
 line 4
 line 5
 line 6
 line 7
 line 8
 line 9
-line 10
+modified 10
`,
      { maxContextLines: 20 },
      undefined,
      fileContents
    );

    // The file content splits into 11 elements (10 lines + trailing empty string).
    // Changed lineNumbers in the hunk: 2, 3, 11, 12 (removed line 2, added line 3,
    // removed line 11, added line 12).
    // With maxContextLines=20, all ranges merge into 1-11.
    expect(result.userPrompt).toContain('Lines 1-11:');
    // Should only have one "Lines X-Y:" block
    const lineBlocks = result.userPrompt.match(/Lines \d+-\d+:/g);
    expect(lineBlocks).toHaveLength(1);
  });

  it('handles file content with no changes in context', () => {
    const fileContents: FileContentMap = {
      'src/test.ts': 'line 1\nline 2\nline 3\n',
    };

    const result = generatePrompt(
      `diff --git a/src/test.ts b/src/test.ts
--- a/src/test.ts
+++ b/src/test.ts
@@ -1 +1 @@
-old
+new
`,
      {},
      undefined,
      fileContents
    );

    // Should still show context for the changed line
    expect(result.userPrompt).toContain('File Context');
    expect(result.userPrompt).toContain('src/test.ts');
  });

  it('handles empty diff', () => {
    const result = generatePrompt('');

    expect(result).toBeDefined();
    expect(result.gitDiff.files).toHaveLength(0);
    expect(result.userPrompt).toContain('Git Diff Analysis Request');
  });

  it('handles diff with only context lines (no changes)', () => {
    const result = generatePrompt(
      `diff --git a/src/test.ts b/src/test.ts
--- a/src/test.ts
+++ b/src/test.ts
@@ -1 +1 @@
 line 1
`
    );

    expect(result).toBeDefined();
    expect(result.gitDiff.files).toHaveLength(1);
  });
});

describe('GeneratedPrompt structure', () => {
  it('prompt contains system and user portions', () => {
    const result = generatePrompt(sampleDiff);

    expect(result.prompt).toContain(result.systemPrompt);
    expect(result.prompt).toContain(result.userPrompt);
    expect(result.prompt).toContain('---');
  });

  it('config reflects the actual settings used', () => {
    const config: PromptConfig = {
      systemPrompt: 'My system',
      includeFileContext: false,
      maxContextLines: 25,
      includeCommitMessage: true,
      language: 'javascript',
    };

    const result = generatePrompt(sampleDiff, config);

    expect(result.config.systemPrompt).toBe('My system');
    expect(result.config.includeFileContext).toBe(false);
    expect(result.config.maxContextLines).toBe(25);
    expect(result.config.includeCommitMessage).toBe(true);
    expect(result.config.language).toBe('javascript');
  });
});

describe('generateStructuredPrompt', () => {
  it('generates a structured prompt with file context', () => {
    const fileContents: FileContentMap = {
      'src/app.ts': 'console.log("hello");\n',
    };

    const result = generateStructuredPrompt(
      `diff --git a/src/app.ts b/src/app.ts
--- a/src/app.ts
+++ b/src/app.ts
@@ -1 +1 @@
-console.log("hello");
+console.log("world");
`,
      fileContents
    );

    expect(result).toBeDefined();
    expect(result.prompt).toContain('Git Diff Analysis Request');
    expect(result.prompt).toContain('File Context');
    expect(result.prompt).toContain('src/app.ts');
    expect(result.prompt).toContain('console.log("hello")');
  });

  it('generates a structured prompt without file context when map is empty', () => {
    const result = generateStructuredPrompt(
      `diff --git a/src/app.ts b/src/app.ts
--- a/src/app.ts
+++ b/src/app.ts
@@ -1 +1 @@
-old
+new
`
    );

    expect(result).toBeDefined();
    expect(result.prompt).toContain('Git Diff Analysis Request');
    expect(result.prompt).toContain('No file content available for context');
  });

  it('respects config options', () => {
    const fileContents: FileContentMap = {
      'src/app.ts': 'const x = 1;\n',
    };

    const result = generateStructuredPrompt(
      `diff --git a/src/app.ts b/src/app.ts
--- a/src/app.ts
+++ b/src/app.ts
@@ -1 +1 @@
-const x = 1;
+const x = 2;
`,
      fileContents,
      { includeFileContext: false, includeCommitMessage: false }
    );

    expect(result.prompt).not.toContain('File Context');
    expect(result.prompt).not.toContain('Commit Message');
  });

  it('includes commit message when provided', () => {
    const fileContents: FileContentMap = {
      'src/app.ts': 'const x = 1;\n',
    };

    const result = generateStructuredPrompt(
      `diff --git a/src/app.ts b/src/app.ts
--- a/src/app.ts
+++ b/src/app.ts
@@ -1 +1 @@
-const x = 1;
+const x = 2;
`,
      fileContents,
      { includeCommitMessage: true },
      'Fix bug in app'
    );

    expect(result.prompt).toContain('Commit Message');
    expect(result.prompt).toContain('Fix bug in app');
  });

  it('uses custom system prompt', () => {
    const result = generateStructuredPrompt(
      `diff --git a/src/app.ts b/src/app.ts
--- a/src/app.ts
+++ b/src/app.ts
@@ -1 +1 @@
-old
+new
`,
      {},
      { systemPrompt: 'You are a security expert.' }
    );

    expect(result.prompt).toContain('You are a security expert.');
    expect(result.systemPrompt).toBe('You are a security expert.');
  });

  it('uses custom user prompt template', () => {
    const result = generateStructuredPrompt(
      `diff --git a/src/app.ts b/src/app.ts
--- a/src/app.ts
+++ b/src/app.ts
@@ -1 +1 @@
-old
+new
`,
      {},
      { userPromptTemplate: 'Custom template: {{diffs}}' }
    );

    expect(result.userPrompt).toContain('Custom template:');
    expect(result.userPrompt).toContain('src/app.ts');
    // The custom template replaces the default, so default headers are not present
    expect(result.userPrompt).not.toContain('Git Diff Analysis Request');
  });

  it('stores the git diff in the result', () => {
    const rawDiff = `diff --git a/src/app.ts b/src/app.ts
--- a/src/app.ts
+++ b/src/app.ts
@@ -1 +1 @@
-old
+new
`;
    const result = generateStructuredPrompt(rawDiff);

    expect(result.gitDiff.rawDiff).toBe(rawDiff);
    expect(result.gitDiff.files).toHaveLength(1);
  });

  it('stores the diff summary', () => {
    const result = generateStructuredPrompt(
      `diff --git a/src/app.ts b/src/app.ts
--- a/src/app.ts
+++ b/src/app.ts
@@ -1 +1 @@
-old
+new
`
    );

    expect(result.diffSummary).toContain('src/app.ts');
    expect(result.diffSummary).toContain('+1');
    expect(result.diffSummary).toContain('-1');
  });

  it('stores the timestamp', () => {
    const result = generateStructuredPrompt(
      `diff --git a/src/app.ts b/src/app.ts
--- a/src/app.ts
+++ b/src/app.ts
@@ -1 +1 @@
-old
+new
`
    );

    expect(result.timestamp).toBeInstanceOf(Date);
  });

  it('stores the config used', () => {
    const config: PromptConfig = {
      systemPrompt: 'Custom system',
      includeFileContext: false,
      maxContextLines: 30,
      includeCommitMessage: true,
      language: 'python',
    };

    const result = generateStructuredPrompt(
      `diff --git a/src/app.ts b/src/app.ts
--- a/src/app.ts
+++ b/src/app.ts
@@ -1 +1 @@
-old
+new
`,
      {},
      config
    );

    expect(result.config.systemPrompt).toBe('Custom system');
    expect(result.config.includeFileContext).toBe(false);
    expect(result.config.maxContextLines).toBe(30);
    expect(result.config.includeCommitMessage).toBe(true);
    expect(result.config.language).toBe('python');
  });

  it('handles multiple files with context', () => {
    const fileContents: FileContentMap = {
      'src/a.ts': 'export const A = 1;\n',
      'src/b.ts': 'export const B = 2;\n',
    };

    const result = generateStructuredPrompt(
      `diff --git a/src/a.ts b/src/a.ts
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
`,
      fileContents
    );

    expect(result.prompt).toContain('src/a.ts');
    expect(result.prompt).toContain('src/b.ts');
    expect(result.prompt).toContain('export const A');
    expect(result.prompt).toContain('export const B');
  });

  it('handles renamed files', () => {
    const fileContents: FileContentMap = {
      'src/old.ts': 'old content\n',
      'src/new.ts': 'new content\n',
    };

    const result = generateStructuredPrompt(
      `diff --git a/src/old.ts b/src/new.ts
--- a/src/old.ts
+++ b/src/new.ts
@@ -1 +1 @@
-old content
+new content
`,
      fileContents
    );

    expect(result.prompt).toContain('src/old.ts → src/new.ts');
  });

  it('handles binary files gracefully', () => {
    const result = generateStructuredPrompt(
      `diff --git a/image.png b/image.png
Binary files a/image.png and b/image.png differ
`
    );

    expect(result.prompt).toContain('Binary file changed');
  });

  it('handles empty diff', () => {
    const result = generateStructuredPrompt('');

    expect(result).toBeDefined();
    expect(result.gitDiff.files).toHaveLength(0);
    expect(result.prompt).toContain('Git Diff Analysis Request');
  });

  it('uses custom language for syntax highlighting', () => {
    const result = generateStructuredPrompt(
      `diff --git a/src/app.py b/src/app.py
--- a/src/app.py
+++ b/src/app.py
@@ -1 +1 @@
-old
+new
`,
      {},
      { language: 'python' }
    );

    expect(result.prompt).toContain('```python');
  });

  it('returns a complete GeneratedPrompt object', () => {
    const fileContents: FileContentMap = {
      'src/app.ts': 'console.log("hello");\n',
    };

    const result = generateStructuredPrompt(
      `diff --git a/src/app.ts b/src/app.ts
--- a/src/app.ts
+++ b/src/app.ts
@@ -1 +1 @@
-old
+new
`,
      fileContents,
      { systemPrompt: 'System prompt', includeCommitMessage: true },
      'Commit msg'
    );

    // Verify all required fields exist
    expect(result.prompt).toBeDefined();
    expect(result.systemPrompt).toBe('System prompt');
    expect(result.userPrompt).toBeDefined();
    expect(result.gitDiff).toBeDefined();
    expect(result.config).toBeDefined();
    expect(result.timestamp).toBeDefined();
    expect(result.diffSummary).toBeDefined();

    // Verify prompt contains both system and user portions
    expect(result.prompt).toContain(result.systemPrompt);
    expect(result.prompt).toContain(result.userPrompt);
    expect(result.prompt).toContain('---');
  });

  it('respects maxContextLines setting', () => {
    const fileContents: FileContentMap = {
      'src/app.ts':
        'line 1\nline 2\nline 3\nline 4\nline 5\nline 6\nline 7\nline 8\nline 9\nline 10\n',
    };

    const result = generateStructuredPrompt(
      `diff --git a/src/app.ts b/src/app.ts
--- a/src/app.ts
+++ b/src/app.ts
@@ -1,10 +1,10 @@
 line 1
-line 2
+modified 2
 line 3
 line 4
 line 5
 line 6
 line 7
 line 8
 line 9
-line 10
+modified 10
`,
      fileContents,
      { maxContextLines: 20 }
    );

    // With maxContextLines=20, all ranges should merge into one block
    const lineBlocks = result.prompt.match(/Lines \d+-\d+:/g);
    expect(lineBlocks).toHaveLength(1);
    expect(lineBlocks![0]).toContain('Lines 1-11:');
  });

  it('highlights changed lines with > prefix in context', () => {
    const fileContents: FileContentMap = {
      'src/app.ts': 'line 1\nline 2 changed\nline 3\n',
    };

    const result = generateStructuredPrompt(
      `diff --git a/src/app.ts b/src/app.ts
--- a/src/app.ts
+++ b/src/app.ts
@@ -1,3 +1,3 @@
 line 1
-line 2
+line 2 changed
 line 3
`,
      fileContents
    );

    expect(result.prompt).toContain('> 2: line 2 changed');
  });

  it('shows unmodified lines with space prefix in context', () => {
    const fileContents: FileContentMap = {
      'src/app.ts': 'line 1\nline 2\nline 3\n',
    };

    const result = generateStructuredPrompt(
      `diff --git a/src/app.ts b/src/app.ts
--- a/src/app.ts
+++ b/src/app.ts
@@ -1,3 +1,3 @@
 line 1
-line 2
+line 2 changed
 line 3
`,
      fileContents
    );

    expect(result.prompt).toContain('  1: line 1');
  });

  it('merges overlapping context ranges', () => {
    const fileContents: FileContentMap = {
      'src/app.ts':
        'line 1\nline 2\nline 3\nline 4\nline 5\nline 6\nline 7\nline 8\nline 9\nline 10\n',
    };

    const result = generateStructuredPrompt(
      `diff --git a/src/app.ts b/src/app.ts
--- a/src/app.ts
+++ b/src/app.ts
@@ -1,10 +1,10 @@
 line 1
-line 2
+modified 2
 line 3
 line 4
 line 5
 line 6
 line 7
 line 8
 line 9
-line 10
+modified 10
`,
      fileContents,
      { maxContextLines: 20 }
    );

    const lineBlocks = result.prompt.match(/Lines \d+-\d+:/g);
    expect(lineBlocks).toHaveLength(1);
  });

  it('works with default config (no config provided)', () => {
    const fileContents: FileContentMap = {
      'src/app.ts': 'console.log("hello");\n',
    };

    const result = generateStructuredPrompt(
      `diff --git a/src/app.ts b/src/app.ts
--- a/src/app.ts
+++ b/src/app.ts
@@ -1 +1 @@
-old
+new
`,
      fileContents
    );

    expect(result).toBeDefined();
    expect(result.systemPrompt).toBe(
      'You are a helpful coding assistant. Analyze the provided git diff and suggest improvements to the code. Provide your response as a structured diff or code changes that can be applied directly.'
    );
    expect(result.config.includeFileContext).toBe(true);
    expect(result.config.maxContextLines).toBe(50);
  });

  it('prompt contains the full diff section', () => {
    const result = generateStructuredPrompt(
      `diff --git a/src/app.ts b/src/app.ts
--- a/src/app.ts
+++ b/src/app.ts
@@ -1 +1 @@
-old
+new
`
    );

    expect(result.prompt).toContain('### src/app.ts');
    expect(result.prompt).toContain('```typescript');
    expect(result.prompt).toContain('- old');
    expect(result.prompt).toContain('+ new');
    expect(result.prompt).toContain('```');
  });
});
