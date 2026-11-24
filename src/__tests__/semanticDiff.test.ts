/**
 * Tests for semanticDiff
 */

import {
  computeSemanticDiff,
  describeSemanticDiff,
  computeEditDistance,
  type SemanticDiffResult,
} from '../diffprompt-core/semanticDiff';

describe('computeSemanticDiff', () => {
  it('returns identical result for same strings', () => {
    const result = computeSemanticDiff('hello world', 'hello world');

    expect(result.similarity).toBe(1);
    expect(result.insertions).toBe(0);
    expect(result.deletions).toBe(0);
    expect(result.isSignificant).toBe(false);
  });

  it('detects insertions', () => {
    const result = computeSemanticDiff('hello', 'hello world');

    expect(result.insertions).toBeGreaterThan(0);
    expect(result.similarity).toBeLessThan(1);
  });

  it('detects deletions', () => {
    const result = computeSemanticDiff('hello world', 'hello');

    expect(result.deletions).toBeGreaterThan(0);
    expect(result.similarity).toBeLessThan(1);
  });

  it('returns diffs array with correct types', () => {
    const result = computeSemanticDiff('hello', 'hello world');

    const hasInsert = result.diffs.some((d) => d.type === 'insert');
    const hasEqual = result.diffs.some((d) => d.type === 'equal');

    expect(hasEqual).toBe(true);
    expect(hasInsert).toBe(true);
  });

  it('respects significance threshold', () => {
    const result = computeSemanticDiff('hello world', 'hello world', 0.5);

    expect(result.isSignificant).toBe(false);
    expect(result.significanceThreshold).toBe(0.5);
  });

  it('returns empty diffs for empty strings', () => {
    const result = computeSemanticDiff('', '');

    expect(result.similarity).toBe(1);
    expect(result.diffs).toHaveLength(0);
  });

  it('handles completely different strings', () => {
    const result = computeSemanticDiff('abc', 'xyz');

    expect(result.similarity).toBe(0);
    expect(result.isSignificant).toBe(true);
  });
});

describe('describeSemanticDiff', () => {
  it('returns a human-readable summary', () => {
    const description = describeSemanticDiff('hello', 'hello world');

    expect(description).toContain('Semantic Diff Summary');
    expect(description).toContain('Similarity:');
    expect(description).toContain('Insertions:');
    expect(description).toContain('Deletions:');
  });

  it('indicates no significant changes for identical strings', () => {
    const description = describeSemanticDiff('hello world', 'hello world');

    expect(description).toContain('No significant semantic changes detected');
  });

  it('indicates significant changes for different strings', () => {
    const description = describeSemanticDiff('hello', 'goodbye');

    expect(description).toContain('Significant changes detected');
  });
});

describe('computeEditDistance', () => {
  it('returns 0 for identical strings', () => {
    expect(computeEditDistance('hello', 'hello')).toBe(0);
  });

  it('returns 1 for completely different strings', () => {
    expect(computeEditDistance('abc', 'xyz')).toBe(1);
  });

  it('returns a value between 0 and 1', () => {
    const distance = computeEditDistance('hello world', 'hello');

    expect(distance).toBeGreaterThanOrEqual(0);
    expect(distance).toBeLessThanOrEqual(1);
  });

  it('returns 1 when one string is empty', () => {
    expect(computeEditDistance('', 'hello')).toBe(1);
    expect(computeEditDistance('hello', '')).toBe(1);
  });

  it('returns a higher distance for more different strings', () => {
    const close = computeEditDistance('hello', 'hell');
    const far = computeEditDistance('hello', 'xyz');

    expect(far).toBeGreaterThan(close);
  });
});
