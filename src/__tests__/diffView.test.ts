import { computeLineDiff } from '../ui/diffView';

describe('computeLineDiff', () => {
  it('returns unchanged lines with space prefix', () => {
    const d = computeLineDiff('a\nb', 'a\nb');
    expect(d).toBe(' a\n b');
  });

  it('marks added lines with +', () => {
    const d = computeLineDiff('a', 'a\nb');
    expect(d).toContain('+b');
  });

  it('marks removed lines with -', () => {
    const d = computeLineDiff('a\nb', 'a');
    expect(d).toContain('-b');
  });

  it('handles empty old content', () => {
    const d = computeLineDiff('', 'x\ny');
    expect(d).toContain('+x');
    expect(d).toContain('+y');
  });
});
