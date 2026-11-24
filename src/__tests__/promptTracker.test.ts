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
