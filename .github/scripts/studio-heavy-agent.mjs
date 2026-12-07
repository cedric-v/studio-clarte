#!/usr/bin/env node
/**
 * Small provider-agnostic coding agent for Studio Clarté heavy operations.
 * It uses OpenAI-compatible tool calling, so the client can choose OpenRouter
 * (DeepSeek by default) or the DeepSeek endpoint directly.
 */
import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const root = process.cwd();
const provider = (process.env.STUDIO_PROVIDER || 'openrouter').toLowerCase();
const apiKey = provider === 'deepseek' ? process.env.DEEPSEEK_API_KEY : process.env.OPENROUTER_API_KEY;
const baseUrl = provider === 'deepseek' ? 'https://api.deepseek.com/chat/completions' : 'https://openrouter.ai/api/v1/chat/completions';
const model = process.env.STUDIO_MODEL || (provider === 'deepseek' ? 'deepseek-chat' : 'deepseek/deepseek-chat');
const prompt = process.env.STUDIO_PROMPT?.trim();

if (!apiKey) throw new Error(`Missing API key for ${provider}. Configure ${provider === 'deepseek' ? 'DEEPSEEK_API_KEY' : 'OPENROUTER_API_KEY'} in repository secrets.`);
if (!prompt) throw new Error('STUDIO_PROMPT is empty.');

function repoPath(value) {
  if (typeof value !== 'string' || !value.trim() || path.isAbsolute(value) || value.includes('..')) {
    throw new Error(`Invalid repository path: ${value}`);
  }
  const resolved = path.resolve(root, value);
  const relative = path.relative(root, resolved);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative) || relative === '.git' || relative.startsWith(`.git${path.sep}`)) {
    throw new Error(`Path outside the repository: ${value}`);
  }
  return resolved;
}

async function listFiles() {
  const result = [];
  async function walk(directory) {
    for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
      if (['.git', 'node_modules', '.wrangler', 'dist', '_site'].includes(entry.name)) continue;
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) await walk(full);
      else result.push(path.relative(root, full));
      if (result.length >= 4000) return;
    }
  }
  await walk(root);
  return result.sort();
}

async function readFile({ path: file }) {
  const content = await fs.readFile(repoPath(file), 'utf8');
  if (content.length > 300_000) return { path: file, truncated: true, content: content.slice(0, 300_000) };
  return { path: file, content };
}

async function writeFile({ path: file, content }) {
  if (typeof content !== 'string' || content.length > 2_000_000) throw new Error('Invalid or oversized file content.');
  const target = repoPath(file);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, content, 'utf8');
  return { path: file, bytes: Buffer.byteLength(content), written: true };
}

async function runCommand({ command }) {
  if (typeof command !== 'string' || !command.trim() || command.length > 4000) throw new Error('Invalid command.');
  // The workflow owns branching, committing and PR creation. Keeping these
  // out of the model toolset prevents it from bypassing the review boundary.
  if (/\bgit\s+(push|commit|reset\s+--hard|clean)\b|\bgh\s+pr\b/i.test(command)) {
    throw new Error('Git push/commit/reset/clean and gh pr commands are reserved for the workflow.');
  }
  // Never pass CI/API credentials to arbitrary repository commands.
  const safeEnv = { ...process.env };
  for (const key of Object.keys(safeEnv)) {
    if (/TOKEN|KEY|SECRET|PASSWORD|CREDENTIAL/i.test(key)) delete safeEnv[key];
  }
  try {
    const result = await exec('bash', ['-lc', command], {
      cwd: root,
      env: safeEnv,
      timeout: 180_000,
      maxBuffer: 40_000,
    });
    return { command, stdout: result.stdout.slice(-20_000), stderr: result.stderr.slice(-20_000), exitCode: 0 };
  } catch (error) {
    return {
      command,
      stdout: error.stdout?.slice(-20_000) || '',
      stderr: error.stderr?.slice(-20_000) || error.message,
      exitCode: typeof error.code === 'number' ? error.code : 1,
    };
  }
}

const tools = [
  { type: 'function', function: { name: 'list_files', description: 'List repository files, excluding build and dependency directories.', parameters: { type: 'object', properties: {}, additionalProperties: false } } },
  { type: 'function', function: { name: 'read_file', description: 'Read a UTF-8 text file from the repository.', parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'], additionalProperties: false } } },
  { type: 'function', function: { name: 'write_file', description: 'Create or replace a UTF-8 text file in the repository.', parameters: { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } }, required: ['path', 'content'], additionalProperties: false } } },
  { type: 'function', function: { name: 'run_command', description: 'Run a non-interactive Linux shell command in the repository. Use for Python, Perl, copies, generators and relevant checks.', parameters: { type: 'object', properties: { command: { type: 'string' } }, required: ['command'], additionalProperties: false } } },
];

const system = `You are the execution agent for Studio Clarté, running inside the client repository on Ubuntu Linux.
Complete the user's request, not just a plan. You can inspect files, write files, and run non-interactive Linux commands including Python and Perl.
Rules:
- Work only inside this repository and preserve its framework and conventions.
- Never access, print or exfiltrate credentials. Do not try to bypass the tool restrictions.
- Do not commit, push, merge, or create a Pull Request; the surrounding workflow does that after you finish.
- Do not change CI permissions, secrets or deployment settings unless explicitly requested.
- Read the relevant files before changing them and run useful lightweight checks when practical.
- Keep changes focused on the user's request. When done, briefly summarize the work.`;

const messages = [{ role: 'system', content: system }, { role: 'user', content: prompt }];
for (let step = 1; step <= 30; step++) {
  const response = await fetch(baseUrl, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${apiKey}`,
      'content-type': 'application/json',
      ...(provider === 'openrouter' ? { 'HTTP-Referer': 'https://studio-clarte.cedricv.com', 'X-Title': 'Studio Clarté' } : {}),
    },
    body: JSON.stringify({ model, messages, tools, tool_choice: 'auto', temperature: 0.1 }),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`${provider} API ${response.status}: ${JSON.stringify(payload)?.slice(0, 1000)}`);
  const message = payload?.choices?.[0]?.message;
  if (!message) throw new Error('The model returned no message.');
  messages.push(message);
  if (!Array.isArray(message.tool_calls) || message.tool_calls.length === 0) {
    if (message.content) console.log(message.content);
    break;
  }
  for (const call of message.tool_calls) {
    let args;
    try { args = JSON.parse(call.function?.arguments || '{}'); } catch { args = {}; }
    let result;
    try {
      if (call.function?.name === 'list_files') result = await listFiles();
      else if (call.function?.name === 'read_file') result = await readFile(args);
      else if (call.function?.name === 'write_file') result = await writeFile(args);
      else if (call.function?.name === 'run_command') result = await runCommand(args);
      else result = { error: `Unknown tool: ${call.function?.name}` };
    } catch (error) {
      result = { error: error instanceof Error ? error.message : String(error) };
    }
    messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result) });
  }
  console.log(`Agent step ${step}/30 completed.`);
  if (step === 30) throw new Error('Maximum agent steps reached before completion.');
}
