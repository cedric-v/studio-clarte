import type { APIRoute } from 'astro';
import { createOctokit, dispatchHeavyWorkflow } from '../../lib/github-edge';

/**
 * POST /api/heavy-operation
 *
 * Queues a prompt on the current site's own GitHub Actions workflow. The
 * Worker only dispatches: all shell/Python/Perl execution happens in the
 * client's Ubuntu runner and the workflow is responsible for opening a PR.
 */
function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

const MAX_PROMPT_CHARS = 20_000;

export const POST: APIRoute = async ({ request, locals }) => {
  const site = locals.siteConfig;
  if (!site) return json({ error: 'Unknown site' }, 404);
  const token = locals.user?.token;
  if (!token) return json({ error: 'Authentication required — please sign in again.' }, 401);

  const body = (await request.json().catch(() => null)) as { prompt?: unknown } | null;
  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
  if (prompt.length < 3) return json({ error: 'A prompt of at least 3 characters is required.' }, 400);
  if (prompt.length > MAX_PROMPT_CHARS) {
    return json({ error: `Prompt too long (maximum ${MAX_PROMPT_CHARS} characters).` }, 413);
  }

  // Created server-side so a caller cannot impersonate or observe another
  // operation by choosing a request id. It is also safe to expose in the run
  // title because it contains no prompt data.
  const requestId = crypto.randomUUID();
  try {
    await dispatchHeavyWorkflow(
      createOctokit(token),
      site.repo,
      site.heavyWorkflow,
      site.defaultBranch,
      { prompt, request_id: requestId, base_branch: site.defaultBranch },
    );
    return json({
      requestId,
      createdAt: new Date().toISOString(),
      workflowUrl: `https://github.com/${site.repo}/actions/workflows/${site.heavyWorkflow}`,
    }, 202);
  } catch (error) {
    console.error('[heavy-operation/dispatch]', error);
    return json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Unable to dispatch the GitHub Actions workflow. Is the workflow installed on this repository?',
      },
      502,
    );
  }
};
