/**
 * OAuth helpers shared by /api/auth/login and /api/auth/callback.
 */

/** Cookie that binds the OAuth `state` to the browser that started the login. */
export const OAUTH_STATE_COOKIE = 'sc_oauth_state';

/**
 * Only same-site paths are accepted as post-login destinations
 * (`/foo?bar`), never `//evil.com`, `/\evil.com` or absolute URLs —
 * otherwise `/login?next=https://evil.com` becomes an open redirect.
 */
export function safeNextPath(value: string | null | undefined): string {
  if (!value || !value.startsWith('/')) return '/';
  if (value.startsWith('//') || value.startsWith('/\\')) return '/';
  return value;
}

interface RepoPermissions {
  admin?: boolean;
  maintain?: boolean;
  push?: boolean;
}

/**
 * True when the GitHub `GET /repos/{owner}/{repo}` payload grants WRITE access.
 * Read access is not enough: on a public repository every GitHub account can
 * read, so "the repo is visible" would let anyone into the studio.
 */
export function hasWriteAccess(repoPayload: unknown): boolean {
  const permissions = (repoPayload as { permissions?: RepoPermissions } | null)?.permissions;
  return Boolean(permissions && (permissions.admin || permissions.maintain || permissions.push));
}

/**
 * Access is checked at login for ONE host site, but sessions share one KV
 * namespace: without this check, a client could replay their session id on
 * another client's domain (or on the agency domain) and use its vault keys.
 * Sessions created before `siteId` existed are refused (log in again).
 */
export function sessionMatchesSite(
  session: { siteId?: string } | null | undefined,
  hostSite: { id: string } | null | undefined,
): boolean {
  return Boolean(session?.siteId && hostSite && session.siteId === hostSite.id);
}
