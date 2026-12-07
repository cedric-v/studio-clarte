import { describe, expect, it } from 'vitest';
import { hasWriteAccess, safeNextPath } from '../src/lib/oauth-guard';

describe('safeNextPath (anti open-redirect)', () => {
  it.each([
    ['/dashboard?tab=1', '/dashboard?tab=1'],
    ['/', '/'],
  ])('accepte %s', (input, expected) => expect(safeNextPath(input)).toBe(expected));

  it.each([null, undefined, '', 'https://evil.com', '//evil.com', '/\\evil.com', 'evil.com', 'javascript:alert(1)'])(
    'refuse %j',
    (input) => expect(safeNextPath(input as string | null | undefined)).toBe('/'),
  );
});

describe('hasWriteAccess', () => {
  it('accepte admin, maintain ou push', () => {
    for (const p of ['admin', 'maintain', 'push']) expect(hasWriteAccess({ permissions: { [p]: true } })).toBe(true);
  });
  it('refuse un accès en lecture seule ou une charge utile invalide', () => {
    expect(hasWriteAccess({ permissions: { pull: true, push: false } })).toBe(false);
    expect(hasWriteAccess({})).toBe(false);
    expect(hasWriteAccess(null)).toBe(false);
    expect(hasWriteAccess('x')).toBe(false);
  });
});
