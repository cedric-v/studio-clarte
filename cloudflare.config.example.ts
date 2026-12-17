// Template for the GITIGNORED local `cloudflare.config.ts` (read by @astrojs/cloudflare 15).
// Copy it, fill in the values. Plain vars MUST live here, not in the dashboard: the Workers
// "Versions" model bakes them into each version, so dashboard-only vars are dropped on the
// next deploy ("Domain not configured" 404s). Secrets: `npx cf secrets` / `wrangler secret put`.
import { bindings, defineConfig } from "cf/config";

export default defineConfig({
	accountId: "<ACCOUNT_ID>",
	worker: {
		name: "studio-clarte",
		compatibilityDate: "2025-08-01",
		compatibilityFlags: ["nodejs_compat"],
		observability: { enabled: true, headSamplingRate: 0.1, logs: { invocationLogs: false } },
		env: {
			AGENCY_DOMAIN: bindings.text("studio.yourdomain.com"),
			DEFAULT_SITE_ID: bindings.text("agence"),
			SITE_DOMAINS: bindings.text("{}"),
			SITE_OVERRIDES: bindings.text("{}"),
			SESSION_TTL_SECONDS: bindings.json(604800),
			KV: bindings.kv({ id: "<KV_NAMESPACE_ID>" }), // `npx wrangler kv namespace list`
		},
	},
});
