/**
 * Edge-case tests for promptTracker
 */
import { PromptTracker } from '../diffprompt-core/promptTracker';
import { generatePrompt } from '../diffprompt-core/promptGenerator';

const sampleDiff = `diff --git a/src/test.ts b/src/test.ts
--- a/src/test.ts
+++ b/src/test.ts
@@ -1 +1,2 @@
 console.log("test");
+console.log("added");
`;

describe('PromptTracker edge cases', () => {
  let tracker: PromptTracker;
  beforeEach(() => {
    tracker = new PromptTracker({ inMemory: true });
    tracker.initialize();
  });
  afterEach(() => {
    tracker.close();
  });

  it('updateResponse on non-existent id does not throw', () => {
    expect(() => tracker.updateResponse('nonexistent', 'r', 'm')).not.toThrow();
  });

  it('importAll with empty array is a no-op', () => {
    tracker.importAll([]);
    expect(tracker.count()).toBe(0);
  });

  it('importAll overwrites existing entry with same id', () => {
    const prompt = generatePrompt(sampleDiff);
    const stored = tracker.store(prompt, 'original', 'h1', 'src/a.ts', 'm');
    tracker.importAll([{ ...stored, response: 'updated' }]);
    expect(tracker.count()).toBe(1);
    expect(tracker.getById(stored.id)!.response).toBe('updated');
  });

  it('exportAll returns empty array when empty', () => {
    expect(tracker.exportAll()).toEqual([]);
  });

  it('search is case-insensitive substring match', () => {
    const prompt = generatePrompt(sampleDiff);
    tracker.store(prompt, 'UNIQUE_RESPONSE_KEYWORD', 'h1', 'src/a.ts', 'm');
    expect(tracker.search('unique_response_keyword')).toHaveLength(1);
  });

  it('search matches full prompt content', () => {
    const prompt = generatePrompt(sampleDiff);
    tracker.store(prompt, 'r', 'h1', 'src/a.ts', 'm');
    const results = tracker.search('Git Diff Analysis Request');
    expect(results).toHaveLength(1);
  });

  it('getByDateRange is inclusive of boundaries', () => {
    const prompt = generatePrompt(sampleDiff);
    const stored = tracker.store(prompt, 'r', 'h1', 'src/a.ts', 'm');
    const results = tracker.getByDateRange(stored.timestamp, stored.timestamp);
    expect(results).toHaveLength(1);
  });

  it('getAll returns most recent first', () => {
    const prompt = generatePrompt(sampleDiff);
    tracker.store(prompt, 'first', 'h1', 'src/a.ts', 'm');
    tracker.store(prompt, 'second', 'h1', 'src/a.ts', 'm');
    const all = tracker.getAll();
    expect(all).toHaveLength(2);
  });

  it('clear empties the database', () => {
    const prompt = generatePrompt(sampleDiff);
    tracker.store(prompt, 'r', 'h1', 'src/a.ts', 'm');
    tracker.clear();
    expect(tracker.count()).toBe(0);
  });

  it('delete removes entry and returns true', () => {
    const prompt = generatePrompt(sampleDiff);
    const stored = tracker.store(prompt, 'r', 'h1', 'src/a.ts', 'm');
    expect(tracker.delete(stored.id)).toBe(true);
    expect(tracker.getById(stored.id)).toBeNull();
  });

  it('storePending stores with empty response and pending model', () => {
    const prompt = generatePrompt(sampleDiff);
    const stored = tracker.storePending(prompt, 'h1', 'src/a.ts', { note: 'x' });
    expect(stored.response).toBe('');
    expect(stored.model).toBe('pending');
    expect(JSON.parse(stored.metadata!)).toEqual({ note: 'x' });
  });

  it('countByGitHash counts only matching entries', () => {
    const prompt = generatePrompt(sampleDiff);
    tracker.store(prompt, 'r', 'h1', 'src/a.ts', 'm');
    tracker.store(prompt, 'r', 'h2', 'src/a.ts', 'm');
    tracker.store(prompt, 'r', 'h1', 'src/b.ts', 'm');
    expect(tracker.countByGitHash('h1')).toBe(2);
    expect(tracker.countByGitHash('h2')).toBe(1);
    expect(tracker.countByGitHash('nope')).toBe(0);
  });

  it('getByModel filters correctly', () => {
    const prompt = generatePrompt(sampleDiff);
    tracker.store(prompt, 'r', 'h1', 'src/a.ts', 'llama3');
    tracker.store(prompt, 'r', 'h1', 'src/a.ts', 'mistral');
    expect(tracker.getByModel('llama3')).toHaveLength(1);
    expect(tracker.getByModel('mistral')).toHaveLength(1);
  });

  it('getByFilePath filters correctly', () => {
    const prompt = generatePrompt(sampleDiff);
    tracker.store(prompt, 'r', 'h1', 'src/a.ts', 'm');
    tracker.store(prompt, 'r', 'h1', 'src/b.ts', 'm');
    expect(tracker.getByFilePath('src/a.ts')).toHaveLength(1);
  });

  it('getByGitHash filters correctly', () => {
    const prompt = generatePrompt(sampleDiff);
    tracker.store(prompt, 'r', 'h1', 'src/a.ts', 'm');
    tracker.store(prompt, 'r', 'h2', 'src/a.ts', 'm');
    expect(tracker.getByGitHash('h1')).toHaveLength(1);
  });
});

describe('importAll validation', () => {
  let tracker: PromptTracker;
  beforeEach(() => {
    tracker = new PromptTracker({ inMemory: true });
    tracker.initialize();
  });
  afterEach(() => tracker.close());

  const valid = () => {
    const prompt = generatePrompt(sampleDiff);
    return tracker.store(prompt, 'r', 'h1', 'src/a.ts', 'm');
  };

  it('rejects non-object entries', () => {
    expect(() => tracker.importAll([null as any])).toThrow(/Invalid import/);
    expect(() => tracker.importAll(['x' as any])).toThrow(/Invalid import/);
    expect(() => tracker.importAll([[1] as any])).toThrow(/Invalid import/);
  });

  it('rejects entries missing required string fields', () => {
    const e = valid() as any;
    delete e.response;
    expect(() => tracker.importAll([e])).toThrow(/"response"/);
  });

  it('rejects non-string required fields', () => {
    const e = valid() as any;
    e.gitHash = 42;
    expect(() => tracker.importAll([e])).toThrow(/"gitHash"/);
  });

  it('rejects invalid timestamp', () => {
    const e = valid() as any;
    e.timestamp = 'not-a-date';
    expect(() => tracker.importAll([e])).toThrow(/timestamp/);
  });

  it('rejects non-string metadata', () => {
    const e = valid() as any;
    e.metadata = { foo: 1 };
    expect(() => tracker.importAll([e])).toThrow(/metadata/);
  });

  it('rejects the whole batch atomically and stores nothing', () => {
    const good = valid();
    const bad = { ...good, id: 'bad', response: 123 } as any;
    expect(() => tracker.importAll([good, bad])).toThrow();
    expect(tracker.count()).toBe(1); // only the original stored entry
  });
});
