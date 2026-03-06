/** @jest-environment node */
import { generateUUID } from '../utils/uuid';

describe('generateUUID()', () => {
  it('returns a string of length 36', () => {
    expect(generateUUID()).toHaveLength(36);
  });

  it('matches the RFC-4122 v4 format', () => {
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    expect(generateUUID()).toMatch(uuidRegex);
  });

  it('generates unique IDs on consecutive calls', () => {
    const ids = new Set(Array.from({ length: 1_000 }, generateUUID));
    expect(ids.size).toBe(1_000);
  });

  it('always has version digit "4" at position 14', () => {
    for (let i = 0; i < 20; i++) {
      expect(generateUUID()[14]).toBe('4');
    }
  });

  it('always has a variant digit of 8, 9, a or b at position 19', () => {
    const valid = new Set(['8', '9', 'a', 'b']);
    for (let i = 0; i < 20; i++) {
      expect(valid.has(generateUUID()[19])).toBe(true);
    }
  });
});
