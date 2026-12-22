import { describe, expect, it } from 'vitest';
import { hasWriteAccess, safeNextPath, sessionMatchesSite } from '../src/lib/oauth-guard';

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

describe('sessionMatchesSite (isolation entre clients)', () => {
  it('accepte la session sur son propre site', () => {
    expect(sessionMatchesSite({ siteId: 'client-a' }, { id: 'client-a' })).toBe(true);
  });
  it('refuse la session rejouée ailleurs, sans site, ou sur un hôte inconnu', () => {
    expect(sessionMatchesSite({ siteId: 'client-a' }, { id: 'client-b' })).toBe(false);
    expect(sessionMatchesSite({ siteId: 'client-a' }, { id: 'agence' })).toBe(false);
    expect(sessionMatchesSite({}, { id: 'client-a' })).toBe(false);
    expect(sessionMatchesSite({ siteId: 'client-a' }, null)).toBe(false);
    expect(sessionMatchesSite(null, { id: 'client-a' })).toBe(false);
  });
});
