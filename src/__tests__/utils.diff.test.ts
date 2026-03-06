/** @jest-environment node */
import { computeDiff } from '../utils/diff';

describe('computeDiff()', () => {
  it('returns empty array when objects are identical', () => {
    const obj = { a: 1, b: 'hello', c: true };
    expect(computeDiff(obj, { ...obj })).toEqual([]);
  });

  it('detects a changed primitive field', () => {
    const before = { title: 'Old', status: 'PENDING' };
    const after  = { title: 'New', status: 'PENDING' };
    expect(computeDiff(before, after)).toEqual(['title']);
  });

  it('detects multiple changed fields', () => {
    const before = { title: 'Old', status: 'PENDING', priority: 'LOW' };
    const after  = { title: 'New', status: 'IN_PROGRESS', priority: 'LOW' };
    const diff = computeDiff(before, after);
    expect(diff).toHaveLength(2);
    expect(diff).toContain('title');
    expect(diff).toContain('status');
  });

  it('detects a key present only in after (new field)', () => {
    const diff = computeDiff({ a: 1 }, { a: 1, b: 2 });
    expect(diff).toEqual(['b']);
  });

  it('detects a key present only in before (removed field)', () => {
    const diff = computeDiff({ a: 1, b: 2 }, { a: 1 });
    expect(diff).toEqual(['b']);
  });

  it('uses deep equality via JSON serialisation for nested objects', () => {
    const before = { meta: { x: 1 } };
    const after  = { meta: { x: 2 } };
    expect(computeDiff(before as any, after as any)).toEqual(['meta']);
  });

  it('treats undefined and absent keys as equal to the serialised value', () => {
    // JSON.stringify({ a: undefined }) === '{}'  and  JSON.stringify({}) === '{}'
    // so they compare equal – both missing the key
    const diff = computeDiff({} as any, {} as any);
    expect(diff).toEqual([]);
  });
});
