/**
 * Tests for promptGenerator
 */

import {
  generatePrompt,
  generateMinimalPrompt,
  generateDetailedPrompt,
  type PromptConfig,
  type GeneratedPrompt,
} from '../diffprompt-core/promptGenerator';

describe('generatePrompt', () => {
  const sampleDiff = `diff --git a/src/hello.ts b/src/hello.ts
--- a/src/hello.ts
+++ b/src/hello.ts
@@ -1 +1,2 @@
 console.log("hello");
+console.log("world");
`;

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
      userPromptTemplate: 'Before{{#if fileContext}}[context]{{/if}}After',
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
});
