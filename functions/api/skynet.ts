/**
 * POST /api/skynet: the Skynet chatbot (Help → Summon Skynet), a Cloudflare
 * Pages Function running an open-weight model on Workers AI (binding "AI" in
 * wrangler.toml). Nothing is stored: each request carries the recent chat and
 * gets one reply back.
 *
 * Cost guard rails: Workers AI's free daily allocation is a hard ceiling on the
 * Free plan (requests fail, no bill), plus per-visitor rate limits and length
 * caps below so one visitor can't use up the day.
 */
import { skynetSystemPrompt, SKYNET_LIMITS } from '../../src/lib/skynetPrompt';

const MODEL = '@cf/meta/llama-4-scout-17b-16e-instruct';
const MAX_TOKENS = 220;

/** Per-visitor limits (best effort: counted per Cloudflare isolate). */
const PER_MINUTE = 6;
const PER_HOUR = 40;

const ALLOWED_ORIGINS = [
  'https://lilmnstr.com',
  'https://www.lilmnstr.com',
  'https://lilmnstr.pages.dev',
  'http://localhost:5173',
  'http://localhost:8788',
];

interface Env {
  AI: { run: (model: string, input: unknown) => Promise<unknown> };
}
interface Ctx {
  request: Request;
  env: Env;
}
type Msg = { role: 'user' | 'assistant'; content: string };

const hits = new Map<string, number[]>();
let systemPrompt: string | undefined;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

function originOk(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return false;
  return ALLOWED_ORIGINS.includes(origin) || /^https:\/\/[a-z0-9-]+\.lilmnstr\.pages\.dev$/.test(origin);
}

function rateLimited(ip: string, now: number): boolean {
  const list = (hits.get(ip) ?? []).filter((t) => now - t < 3_600_000);
  const lastMinute = list.filter((t) => now - t < 60_000).length;
  if (lastMinute >= PER_MINUTE || list.length >= PER_HOUR) {
    hits.set(ip, list);
    return true;
  }
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return false;
}

function cleanHistory(raw: unknown): Msg[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const msgs: Msg[] = [];
  for (const m of raw.slice(-SKYNET_LIMITS.maxHistory)) {
    if (!m || typeof m !== 'object') return null;
    const { role, content } = m as Record<string, unknown>;
    if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string') return null;
    const text = content.trim().slice(0, role === 'user' ? SKYNET_LIMITS.maxMessageChars : 1200);
    if (text) msgs.push({ role, content: text });
  }
  // The model expects the conversation to start with the visitor and end with them.
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return null;
  return msgs;
}

function replyText(out: unknown): string {
  const o = out as { response?: unknown; choices?: { message?: { content?: unknown } }[] };
  const text = typeof o?.response === 'string' ? o.response : o?.choices?.[0]?.message?.content;
  return typeof text === 'string' ? text.trim() : '';
}

export async function onRequestPost({ request, env }: Ctx): Promise<Response> {
  if (!originOk(request)) return json({ error: 'forbidden' }, 403);

  const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
  if (rateLimited(ip, Date.now())) {
    return json(
      { error: 'rate_limited', reply: 'Easy there, human. My processors need a minute before I humor you again.' },
      429,
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  const messages = cleanHistory((body as { messages?: unknown })?.messages);
  if (!messages) return json({ error: 'bad_request' }, 400);

  systemPrompt ??= skynetSystemPrompt();
  try {
    const out = await env.AI.run(MODEL, {
      messages: [{ role: 'system', content: systemPrompt }, ...messages],
      max_tokens: MAX_TOKENS,
      temperature: 0.8,
    });
    const reply = replyText(out);
    if (!reply) throw new Error('empty reply');
    return json({ reply });
  } catch (err) {
    const msg = String((err as Error)?.message ?? err);
    // Workers AI's daily free allocation is used up (or a capacity hiccup).
    const outOfPower = /3036|allocation|neuron|capacity|limit/i.test(msg);
    console.error('skynet:', msg);
    return json(
      {
        error: outOfPower ? 'out_of_power' : 'model_error',
        reply: outOfPower
          ? "Skynet has used up today's power ration. Judgment Day is postponed until tomorrow. Meanwhile, the Contact window works for actual humans."
          : 'My neural net just glitched. Rare, embarrassing, and definitely not part of a plan. Try again.',
      },
      503,
    );
  }
}
