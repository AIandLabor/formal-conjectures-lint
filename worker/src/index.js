// fclint-explain: plain-English explanations of fc-lint findings, via NVIDIA NIM.
// The NIM key is a Worker secret (NVIDIA_NIM_API_KEY). Nothing secret is in this file.

const ALLOWED_ORIGINS = [
  "https://fclint.pages.dev",
];
const ALLOWED_PREVIEW = /^https:\/\/[a-z0-9-]+\.fclint\.pages\.dev$/;
const MAX_BODY_BYTES = 4096;
const MAX_CONTEXT_CHARS = 1500;
const MAX_MESSAGE_CHARS = 400;
const DAILY_LIMIT = 20;
const NIM_URL = "https://integrate.api.nvidia.com/v1/chat/completions";
const MODELS = ["nvidia/nemotron-3.5-lightning-30b-a3b", "qwen/qwen4-35b-a3b"];

const RULES = {
  FC001: "copyright header missing, malformed, or has the wrong owner",
  FC002: "copyright year is not a four-digit year",
  FC101: "unknown problem category",
  FC102: "statement has no @[category ...] attribute",
  FC103: "statement has more than one @[category ...] attribute",
  FC104: "invalid AMS subject classification code",
  FC105: "statement has no @[AMS ...] subject tag",
  FC106: "duplicate AMS subject code",
  FC107: "@[question ...] used outside research open/solved",
  FC108: "malformed @[question ...] attribute",
  FC201: "missing module docstring (/-! ... -/)",
  FC202: "more than one module docstring",
  FC203: "research/textbook statement has no declaration docstring (/-- ... -/)",
  FC204: "empty docstring",
  FC205: "malformed Markdown reference link in a docstring",
  FC206: "module docstring has no reference to a source",
  FC207: "missing `module` header or `@[expose] public section`",
  FC301: "`admit` is not allowed",
  FC302: "new `axiom` declarations are not allowed",
  FC303: "deprecated `answer(...)` syntax",
  FC304: "`sorry` used outside a proof or a `<name>.answer` definition",
  FC305: "`@[category research open]` statement proved without `sorry`",
  FC306: "`<name>.answer` definition without a `@[question value]` statement",
  FC401: "module name component needs guillemets; suggested `lake build` command",
  FC402: "OEIS file name has leading zeros",
};

const STATIC = {
  FC001: "Every formal-conjectures file must begin with the standard Apache 2.0 copyright header, and the owner line must read exactly \"Copyright YYYY The Formal Conjectures Authors.\" Copy the header from an existing file in the repository (or from this project's fixed example) and keep its text unchanged; list yourself in AUTHORS instead of the header.",
  FC002: "The copyright header's year must be a four-digit year such as 2025 or 2026. Replace the year on the \"Copyright ...\" line with the current four-digit year.",
  FC101: "The @[category ...] attribute names the kind of statement, and only five values are allowed: research open, research solved, textbook, API and test. Change the category to one of these, spelled exactly like that.",
  FC102: "Every theorem, lemma and example in a formal-conjectures file needs a @[category ...] attribute saying what kind of statement it is. Add something like @[category research open] (together with an AMS tag) directly above the declaration.",
  FC103: "A statement must have exactly one @[category ...] attribute, but this one has more than one. Remove the extra category attributes so only the correct one remains.",
  FC104: "AMS subject tags must be main subject codes from the Mathematics Subject Classification 2020, such as 5 (combinatorics), 11 (number theory) or 20 (group theory). Codes like 2, 4 or 99 are not main subjects. Replace the code with the MSC2020 code for the statement's area.",
  FC105: "Every statement should carry at least one @[AMS ...] tag naming its mathematical subject, for example @[AMS 11] for number theory. Add an AMS tag to the attribute list above the declaration.",
  FC106: "The same AMS subject code is listed more than once on this statement. Remove the duplicate so each code appears only once.",
  FC107: "The @[question] and @[question value] attributes mark statements posed as questions, and they only belong on problems categorised as research open or research solved. Either remove the question attribute or change the category to research open or research solved.",
  FC108: "A question attribute must be exactly @[question] (a yes/no question) or @[question value] (a question asking for a value). Rewrite the attribute in one of those two forms.",
  FC201: "Each file should start with a module docstring, written /-! ... -/, that introduces the problem. Add one after the imports, with a title and a short description.",
  FC202: "A file should have only one module docstring (/-! ... -/), but this file has more. Keep the first one and turn the later ones into plain block comments (/- ... -/).",
  FC203: "Statements categorised as research open, research solved or textbook need their own declaration docstring (/-- ... -/) explaining the statement in words. Add a /-- ... -/ comment directly above the declaration's attributes.",
  FC204: "This docstring is empty. Write a short description of the problem or statement inside it, or remove the empty docstring.",
  FC205: "A Markdown link in a docstring is malformed: the link text or URL is empty, the closing ) is missing, the URL contains a space, or it uses an unusual scheme. Write links as [text](https://example.org/page) with both parts filled in.",
  FC206: "The module docstring does not cite where the problem comes from. Add a *References:* list with a link to the source, such as the paper, Wikipedia page or erdosproblems.com entry.",
  FC207: "formal-conjectures uses Lean's module system: the file needs a line containing just \"module\" after the copyright header, and an \"@[expose] public section\" line before its declarations. Without them the declarations are private. Add the missing line or lines.",
  FC301: "admit is not allowed in formal-conjectures files. In conjecture statements, leave the proof as \"sorry\" instead; if the result is proved, give the actual proof.",
  FC302: "New axiom declarations are not allowed in formal-conjectures files, because they could assume the very thing being stated. Remove the axiom and state the claim as a theorem or lemma instead.",
  FC303: "The answer(...) syntax is deprecated. State a yes/no question as a plain proposition tagged @[question], or for a value question put the unknown in a definition named <theorem>.answer with value sorry, and tag the theorem @[question value].",
  FC304: "sorry may appear in proofs, or in the <name>.answer definition of a value question, but not in other definitions, which would be placeholder definitions. Fill in the definition properly, or rename it to <theorem>.answer if it is the unknown of a value question.",
  FC305: "This statement is tagged research open, but its proof does not contain sorry, so it may already be proved. If it is proved, change the category to research solved.",
  FC306: "This <name>.answer definition has no matching statement tagged @[question value]. Add @[question value] to the corresponding theorem, or check that the definition name matches the theorem name.",
  FC401: "Lean module names cannot start with a digit, so a file like OEIS/12345.lean must be built with guillemets around that part of the name. Use the lake build command shown in the note; the file itself does not need to change.",
  FC402: "OEIS files are named by their sequence number without leading zeros, for example 56777.lean rather than 056777.lean. Rename the file to drop the leading zeros.",
};

function originAllowed(origin) {
  return !!origin && (ALLOWED_ORIGINS.includes(origin) || ALLOWED_PREVIEW.test(origin));
}

function corsHeaders(origin) {
  const h = { "Vary": "Origin" };
  if (originAllowed(origin)) {
    h["Access-Control-Allow-Origin"] = origin;
    h["Access-Control-Allow-Methods"] = "POST, OPTIONS";
    h["Access-Control-Allow-Headers"] = "Content-Type";
    h["Access-Control-Max-Age"] = "86400";
  }
  return h;
}

function json(obj, status, origin, extra) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: Object.assign({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }, corsHeaders(origin), extra || {}),
  });
}

async function sha256hex(s) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function rateLimited(env, ip) {
  // Per-IP daily counter in KV. Best effort: KV is eventually consistent, so a
  // quick burst can exceed the limit slightly. If KV is not bound, fall back to
  // the Cache API.
  const day = new Date().toISOString().slice(0, 10);
  const h = await sha256hex(ip);
  if (env.RATE_LIMIT) {
    const key = "rl:" + day + ":" + h;
    const count = parseInt((await env.RATE_LIMIT.get(key)) || "0", 10) || 0;
    if (count >= DAILY_LIMIT) return true;
    await env.RATE_LIMIT.put(key, String(count + 1), { expirationTtl: 172800 });
    return false;
  }
  const key = new Request("https://fclint-explain.ratelimit/" + day + "/" + h);
  const cache = caches.default;
  const hit = await cache.match(key);
  const count = hit ? parseInt(await hit.text(), 10) || 0 : 0;
  if (count >= DAILY_LIMIT) return true;
  await cache.put(key, new Response(String(count + 1), { headers: { "Cache-Control": "max-age=86400" } }));
  return false;
}

async function askNim(env, code, message, context) {
  const prompt =
    "A Lean 4 linter for google-deepmind/formal-conjectures reported this finding.\n" +
    "Rule " + code + ": " + RULES[code] + "\n" +
    "Linter message: " + message + "\n" +
    "Nearby lines:\n" + context + "\n\n" +
    "Correct fix for this rule: " + STATIC[code] + "\n\n" +
    "Using the correct fix above, explain in 2-3 plain-English sentences what is wrong in these lines and how to fix it. Do not invent other fixes. Reply with the explanation only.";
  for (const model of MODELS) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 20000);
      const resp = await fetch(NIM_URL, {
        method: "POST",
        headers: { "Authorization": "Bearer " + env.NVIDIA_NIM_API_KEY, "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: prompt }],
          temperature: 0.2,
          max_tokens: 300,
          chat_template_kwargs: { enable_thinking: false },
        }),
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      if (!resp.ok) continue;
      const data = await resp.json();
      let txt = (((data.choices || [])[0] || {}).message || {}).content || "";
      txt = txt.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
      if (txt) return { text: txt.slice(0, 1200), model };
    } catch (e) {
      // try next model
    }
  }
  return null;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      if (!originAllowed(origin)) return new Response(null, { status: 403, headers: { "Vary": "Origin" } });
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    if (url.pathname === "/" || url.pathname === "/health") {
      return json({ ok: true, service: "fclint-explain" }, 200, origin);
    }
    if (url.pathname !== "/explain") return json({ error: "not found" }, 404, origin);
    if (request.method !== "POST") return json({ error: "POST only" }, 405, origin);
    // Browser requests must come from the web checker. Requests without an Origin
    // header (curl, scripts) are still subject to size caps and the rate limit.
    if (origin && !originAllowed(origin)) return json({ error: "origin not allowed" }, 403, origin);

    const len = parseInt(request.headers.get("Content-Length") || "0", 10);
    if (len > MAX_BODY_BYTES) return json({ error: "request too large" }, 413, origin);
    const raw = await request.text();
    if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) return json({ error: "request too large" }, 413, origin);
    let body;
    try { body = JSON.parse(raw); } catch (e) { return json({ error: "invalid JSON" }, 400, origin); }
    const code = String((body && body.code) || "");
    if (!Object.prototype.hasOwnProperty.call(RULES, code)) return json({ error: "unknown rule code" }, 400, origin);
    const message = String((body && body.message) || "").slice(0, MAX_MESSAGE_CHARS);
    const context = String((body && body.context) || "").slice(0, MAX_CONTEXT_CHARS);

    const cache = caches.default;
    const cacheKey = new Request("https://fclint-explain.cache/v2/" + (await sha256hex(code + "\n" + message + "\n" + context)));
    const cached = await cache.match(cacheKey);
    if (cached) {
      const data = await cached.json();
      return json({ explanation: data.explanation, source: "cache", model: data.model }, 200, origin);
    }

    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    if (await rateLimited(env, ip)) {
      return json({ explanation: STATIC[code], source: "static", reason: "rate_limited" }, 200, origin);
    }

    const nim = env.NVIDIA_NIM_API_KEY ? await askNim(env, code, message, context) : null;
    if (!nim) return json({ explanation: STATIC[code], source: "static", reason: "nim_unavailable" }, 200, origin);

    await cache.put(cacheKey, new Response(JSON.stringify({ explanation: nim.text, model: nim.model }), {
      headers: { "Content-Type": "application/json", "Cache-Control": "max-age=604800" },
    }));
    return json({ explanation: nim.text, source: "nim", model: nim.model }, 200, origin);
  },
};
