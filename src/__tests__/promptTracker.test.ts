/**
 * Tests for promptTracker
 */

import { PromptTracker, type StoredPromptResponse } from '../diffprompt-core/promptTracker';
import { generatePrompt } from '../diffprompt-core/promptGenerator';

describe('PromptTracker', () => {
  let tracker: PromptTracker;

  beforeEach(() => {
    tracker = new PromptTracker({ inMemory: true });
    tracker.initialize();
  });

  afterEach(() => {
    tracker.close();
  });

  const sampleDiff = `diff --git a/src/test.ts b/src/test.ts
--- a/src/test.ts
+++ b/src/test.ts
@@ -1 +1,2 @@
 console.log("test");
+console.log("added");
`;

  const sampleResponse = 'Here is the suggested change: ...';

  it('stores a prompt/response pair', () => {
    const prompt = generatePrompt(sampleDiff);
    const stored = tracker.store(
      prompt,
      sampleResponse,
      'abc123',
      'src/test.ts',
      'llama3'
    );

    expect(stored).toBeDefined();
    expect(stored.id).toBeDefined();
    expect(stored.gitHash).toBe('abc123');
    expect(stored.filePath).toBe('src/test.ts');
    expect(stored.response).toBe(sampleResponse);
    expect(stored.model).toBe('llama3');
  });

  it('stores a pending prompt', () => {
    const prompt = generatePrompt(sampleDiff);
    const stored = tracker.storePending(
      prompt,
      'abc123',
      'src/test.ts'
    );

    expect(stored.response).toBe('');
    expect(stored.model).toBe('pending');
  });

  it('updates a stored response', () => {
    const prompt = generatePrompt(sampleDiff);
    const stored = tracker.store(
      prompt,
      'Initial response',
      'abc123',
      'src/test.ts',
      'llama3'
    );

    tracker.updateResponse(stored.id, 'Updated response', 'llama3');

    const retrieved = tracker.getById(stored.id);
    expect(retrieved).not.toBeNull();
    expect(retrieved!.response).toBe('Updated response');
  });

  it('gets a stored pair by ID', () => {
    const prompt = generatePrompt(sampleDiff);
    const stored = tracker.store(
      prompt,
      sampleResponse,
      'abc123',
      'src/test.ts',
      'llama3'
    );

    const retrieved = tracker.getById(stored.id);
    expect(retrieved).not.toBeNull();
    expect(retrieved!.id).toBe(stored.id);
  });

  it('returns null for non-existent ID', () => {
    const retrieved = tracker.getById('non-existent-id');
    expect(retrieved).toBeNull();
  });

  it('gets all stored pairs', () => {
    const prompt1 = generatePrompt(sampleDiff);
    const prompt2 = generatePrompt(sampleDiff);

    tracker.store(prompt1, 'response1', 'abc123', 'src/test.ts', 'llama3');
    tracker.store(prompt2, 'response2', 'def456', 'src/test2.ts', 'mistral');

    const all = tracker.getAll();
    expect(all).toHaveLength(2);
  });

  it('filters by git hash', () => {
    const prompt1 = generatePrompt(sampleDiff);
    const prompt2 = generatePrompt(sampleDiff);

    tracker.store(prompt1, 'response1', 'abc123', 'src/test.ts', 'llama3');
    tracker.store(prompt2, 'response2', 'def456', 'src/test2.ts', 'mistral');

    const byHash = tracker.getByGitHash('abc123');
    expect(byHash).toHaveLength(1);
    expect(byHash[0].gitHash).toBe('abc123');
  });

  it('filters by file path', () => {
    const prompt1 = generatePrompt(sampleDiff);
    const prompt2 = generatePrompt(sampleDiff);

    tracker.store(prompt1, 'response1', 'abc123', 'src/test.ts', 'llama3');
    tracker.store(prompt2, 'response2', 'def456', 'src/test2.ts', 'mistral');

    const byFile = tracker.getByFilePath('src/test.ts');
    expect(byFile).toHaveLength(1);
    expect(byFile[0].filePath).toBe('src/test.ts');
  });

  it('filters by model', () => {
    const prompt1 = generatePrompt(sampleDiff);
    const prompt2 = generatePrompt(sampleDiff);

    tracker.store(prompt1, 'response1', 'abc123', 'src/test.ts', 'llama3');
    tracker.store(prompt2, 'response2', 'def456', 'src/test2.ts', 'mistral');

    const byModel = tracker.getByModel('llama3');
    expect(byModel).toHaveLength(1);
    expect(byModel[0].model).toBe('llama3');
  });

  it('searches by keyword', () => {
    const prompt = generatePrompt(sampleDiff);

    tracker.store(prompt, 'searchable response', 'abc123', 'src/test.ts', 'llama3');

    const results = tracker.search('searchable');
    expect(results).toHaveLength(1);
  });

  it('returns empty results for non-matching search', () => {
    const prompt = generatePrompt(sampleDiff);

    tracker.store(prompt, 'response', 'abc123', 'src/test.ts', 'llama3');

    const results = tracker.search('nonexistentkeyword');
    expect(results).toHaveLength(0);
  });

  it('counts stored pairs', () => {
    const prompt = generatePrompt(sampleDiff);

    tracker.store(prompt, 'response', 'abc123', 'src/test.ts', 'llama3');
    tracker.store(prompt, 'response', 'def456', 'src/test2.ts', 'llama3');

    expect(tracker.count()).toBe(2);
  });

  it('counts by git hash', () => {
    const prompt = generatePrompt(sampleDiff);

    tracker.store(prompt, 'response', 'abc123', 'src/test.ts', 'llama3');
    tracker.store(prompt, 'response', 'abc123', 'src/test2.ts', 'llama3');
    tracker.store(prompt, 'response', 'def456', 'src/test3.ts', 'llama3');

    expect(tracker.countByGitHash('abc123')).toBe(2);
    expect(tracker.countByGitHash('def456')).toBe(1);
  });

  it('deletes a stored pair', () => {
    const prompt = generatePrompt(sampleDiff);
    const stored = tracker.store(
      prompt,
      'response',
      'abc123',
      'src/test.ts',
      'llama3'
    );

    const deleted = tracker.delete(stored.id);
    expect(deleted).toBe(true);

    const retrieved = tracker.getById(stored.id);
    expect(retrieved).toBeNull();
  });

  it('returns false when deleting non-existent ID', () => {
    const deleted = tracker.delete('non-existent');
    expect(deleted).toBe(false);
  });

  it('clears all stored pairs', () => {
    const prompt = generatePrompt(sampleDiff);

    tracker.store(prompt, 'response', 'abc123', 'src/test.ts', 'llama3');
    tracker.store(prompt, 'response', 'def456', 'src/test2.ts', 'llama3');

    tracker.clear();

    expect(tracker.count()).toBe(0);
  });

  it('exports all pairs', () => {
    const prompt = generatePrompt(sampleDiff);

    tracker.store(prompt, 'response', 'abc123', 'src/test.ts', 'llama3');

    const exported = tracker.exportAll();
    expect(exported).toHaveLength(1);
  });

  it('imports pairs from JSON', () => {
    const prompt = generatePrompt(sampleDiff);
    tracker.store(prompt, 'response', 'abc123', 'src/test.ts', 'llama3');

    const exported = tracker.exportAll();
    tracker.clear();

    tracker.importAll(exported);

    expect(tracker.count()).toBe(1);
  });

  it('closes the database', () => {
    tracker.close();
    // Should not throw after close
  });
});

describe('PromptTracker persistence & date range', () => {
  const sampleDiff = `diff --git a/src/a.ts b/src/a.ts
--- a/src/a.ts
+++ b/src/a.ts
@@ -1 +1 @@
-old
+new
`;

  it('filters by date range', () => {
    const tracker = new PromptTracker({ inMemory: true });
    tracker.initialize();
    const prompt = generatePrompt(sampleDiff);
    tracker.store(prompt, 'r', 'h1', 'src/a.ts', 'm');
    const all = tracker.getByDateRange('2000-01-01T00:00:00.000Z', '2100-01-01T00:00:00.000Z');
    expect(all).toHaveLength(1);
    const none = tracker.getByDateRange('2100-01-01T00:00:00.000Z', '2200-01-01T00:00:00.000Z');
    expect(none).toHaveLength(0);
    tracker.close();
  });

  it('persists to a file-backed database', () => {
    const fs = require('fs');
    const os = require('os');
    const path = require('path');
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'diffprompt-tracker-'));
    const dbPath = path.join(tmpDir, 'tracker.db');
    try {
      const t1 = new PromptTracker({ dbPath });
      t1.initialize();
      const prompt = generatePrompt(sampleDiff);
      const stored = t1.store(prompt, 'persisted', 'h1', 'src/a.ts', 'm', { key: 'value' });
      t1.close();

      const t2 = new PromptTracker({ dbPath });
      const retrieved = t2.getById(stored.id);
      expect(retrieved).not.toBeNull();
      expect(retrieved!.response).toBe('persisted');
      expect(retrieved!.metadata).toBe(JSON.stringify({ key: 'value' }));
      t2.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('round-trips metadata through store/getById', () => {
    const tracker = new PromptTracker({ inMemory: true });
    tracker.initialize();
    const prompt = generatePrompt(sampleDiff);
    const stored = tracker.store(prompt, 'r', 'h1', 'src/a.ts', 'm', { tags: ['x', 'y'] });
    const retrieved = tracker.getById(stored.id);
    expect(JSON.parse(retrieved!.metadata!)).toEqual({ tags: ['x', 'y'] });
    tracker.close();
  });

  it('stores pending prompt and updates it with a response', () => {
    const tracker = new PromptTracker({ inMemory: true });
    tracker.initialize();
    const prompt = generatePrompt(sampleDiff);
    const pending = tracker.storePending(prompt, 'h1', 'src/a.ts');
    tracker.updateResponse(pending.id, 'final response', 'llama3');
    const retrieved = tracker.getById(pending.id);
    expect(retrieved!.response).toBe('final response');
    expect(retrieved!.model).toBe('llama3');
    tracker.close();
  });
});
