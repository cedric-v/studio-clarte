import type { APIRoute } from 'astro';
import { canAccessSite } from '../../../../config/sites';
import { cancelHeavyWorkflowRun, createOctokit } from '../../../../lib/github-edge';

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[4-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const POST: APIRoute = async ({ params, locals }) => {
  const requestId = params.requestId ?? '';
  const site = locals.siteConfig;
  if (!site || !UUID_RE.test(requestId)) return json({ error: 'Invalid operation.' }, 400);
  if (!canAccessSite(locals, site.id)) return json({ error: 'Forbidden' }, 403);
  const token = locals.user?.token;
  if (!token) return json({ error: 'Authentication required.' }, 401);

  try {
    const cancelled = await cancelHeavyWorkflowRun(
      createOctokit(token),
      site.repo,
      site.heavyWorkflow,
      requestId,
    );
    return json({ cancelled });
  } catch (error) {
    console.error('[heavy-operation/cancel]', error);
    return json({ error: error instanceof Error ? error.message : 'Unable to cancel operation.' }, 502);
  }
};
