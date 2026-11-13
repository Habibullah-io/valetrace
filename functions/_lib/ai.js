export const BIG = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
export const SMALL = '@cf/meta/llama-3.1-8b-instruct-fast';

const TIMEOUT_MS = 12000;

async function limited(run) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try { return await run(ctrl.signal); }
  catch { return null; }
  finally { clearTimeout(timer); }
}

export function aiProvider(env = {}) {
  if (env.ANTHROPIC_API_KEY && env.ANTHROPIC_MODEL) return 'anthropic';
  if (env.OPENAI_API_KEY && env.OPENAI_MODEL) return 'openai';
  if (env.AI && typeof env.AI.run === 'function') return 'workers';
  return 'none';
}

export async function llm(env, messages, max = 700, temperature = 0.3) {
  if (!env?.AI || typeof env.AI.run !== 'function') return '';
  for (const model of [BIG, SMALL]) {
    try {
      const r = await env.AI.run(model, { messages, max_tokens: max, temperature });
      const t = (r && (r.response ?? r.result?.response)) || '';
      if (t) return typeof t === 'string' ? t : JSON.stringify(t);
    } catch { /* try the smaller model, then give up */ }
  }
  return '';
}

async function anthropic(env, system, messages, max, signal) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    signal,
    headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: env.ANTHROPIC_MODEL,
      max_tokens: max,
      system: system || '',
      messages: (messages || []).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content || '') })),
    }),
  });
  if (!res.ok) return '';
  const j = await res.json();
  return (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
}

async function openai(env, system, messages, max, signal) {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    signal,
    headers: { authorization: `Bearer ${env.OPENAI_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: env.OPENAI_MODEL,
      max_completion_tokens: max,
      messages: [{ role: 'system', content: system || '' }, ...(messages || []).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content || '') }))],
    }),
  });
  if (!res.ok) return '';
  const j = await res.json();
  return j.choices?.[0]?.message?.content || '';
}

export async function aiText(env, opts = {}) {
  const max = opts.max ?? 400;
  const temperature = opts.temperature ?? 0.2;
  const system = opts.system || '';
  const messages = Array.isArray(opts.messages) ? opts.messages : [];
  try {
    if (env?.ANTHROPIC_API_KEY && env?.ANTHROPIC_MODEL) {
      const text = await limited((signal) => anthropic(env, system, messages, max, signal));
      if (text) return { text, provider: 'anthropic' };
    }
  } catch { /* next provider */ }
  try {
    if (env?.OPENAI_API_KEY && env?.OPENAI_MODEL) {
      const text = await limited((signal) => openai(env, system, messages, max, signal));
      if (text) return { text, provider: 'openai' };
    }
  } catch { /* next provider */ }
  try {
    const packed = system ? [{ role: 'system', content: system }, ...messages] : messages;
    const text = await llm(env, packed, max, temperature);
    if (text) return { text, provider: 'workers' };
  } catch { /* none */ }
  return { text: '', provider: 'none' };
}

export async function aiJSON(env, opts = {}) {
  const r = await aiText(env, {
    system: `${opts.system || ''}\nReply with one JSON object and no other text.`.trim(),
    messages: [{ role: 'user', content: opts.user || '' }],
    max: opts.max ?? 1200,
    temperature: 0.1,
  });
  if (!r.text) return { data: null, text: '', provider: r.provider };
  try {
    const start = r.text.indexOf('{');
    const end = r.text.lastIndexOf('}');
    if (start < 0 || end <= start) return { data: null, text: r.text, provider: r.provider };
    return { data: JSON.parse(r.text.slice(start, end + 1)), text: r.text, provider: r.provider };
  } catch {
    return { data: null, text: r.text, provider: r.provider };
  }
}
