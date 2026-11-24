import { validateConfig, resolveStoragePath, DEFAULT_CONFIG, type DiffPromptConfig } from '../config';


const base: DiffPromptConfig = { ...DEFAULT_CONFIG };

describe('validateConfig', () => {
  it('accepts a valid config', () => {
    expect(validateConfig(base)).toEqual([]);
  });
  it('rejects empty model', () => {
    expect(validateConfig({ ...base, model: ' ' }).some(i => i.key === 'model')).toBe(true);
  });
  it('rejects invalid backend', () => {
    expect(validateConfig({ ...base, backend: 'bogus' as any }).some(i => i.key === 'backend')).toBe(true);
  });
  it('rejects invalid URLs', () => {
    const issues = validateConfig({ ...base, ollamaUrl: 'not-a-url' });
    expect(issues.some(i => i.key === 'ollamaUrl')).toBe(true);
  });
  it('rejects out-of-range maxTokens and temperature', () => {
    const issues = validateConfig({ ...base, maxTokens: 0, temperature: 3 });
    expect(issues.some(i => i.key === 'maxTokens')).toBe(true);
    expect(issues.some(i => i.key === 'temperature')).toBe(true);
  });
  it('rejects out-of-range maxContextLines', () => {
    expect(validateConfig({ ...base, maxContextLines: 999 }).some(i => i.key === 'maxContextLines')).toBe(true);
  });
});

describe('resolveStoragePath', () => {
  it('uses global storage default when storagePath is empty', () => {
    const uri = { fsPath: '/global' } as any;
    expect(resolveStoragePath({ ...base, storagePath: '' }, uri)).toBe('/global/diffprompt.db');
  });
  it('resolves relative storagePath against global storage', () => {
    const uri = { fsPath: '/global' } as any;
    expect(resolveStoragePath({ ...base, storagePath: 'data/my.db' }, uri)).toBe('/global/data/my.db');
  });
  it('keeps absolute storagePath as-is', () => {
    const uri = { fsPath: '/global' } as any;
    expect(resolveStoragePath({ ...base, storagePath: '/abs/my.db' }, uri)).toBe('/abs/my.db');
  });
  it('returns undefined when no storage location available', () => {
    expect(resolveStoragePath({ ...base, storagePath: '' }, undefined)).toBeUndefined();
  });
});
