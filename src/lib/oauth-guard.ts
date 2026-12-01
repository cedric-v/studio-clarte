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
