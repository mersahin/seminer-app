// Almanya'da Emlak – brand site Worker.
// Serves static assets from ./public and handles the contact form (POST /api/contact),
// which is sent via Brevo to CONTACT_TO. Nothing is stored server-side.

const MAX = { name: 120, email: 200, phone: 40, topic: 60, message: 4000 };
const TOPICS = new Set(["seminer", "danismanlik", "yatirim", "isbirligi", "diger"]);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // www -> apex
    if (env.CANONICAL_HOST && url.hostname === `www.${env.CANONICAL_HOST}`) {
      url.hostname = env.CANONICAL_HOST;
      return Response.redirect(url.toString(), 301);
    }

    if (url.pathname === "/api/contact") {
      if (request.method !== "POST") return json({ ok: false, error: "method" }, 405);
      return handleContact(request, env);
    }
    if (url.pathname === "/api/health") return json({ ok: true });

    const res = await env.ASSETS.fetch(request);
    return withSecurityHeaders(res);
  },
};

async function handleContact(request, env) {
  // Same-origin only.
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== new URL(request.url).host) {
    return json({ ok: false, error: "origin" }, 403);
  }

  let data;
  try {
    const ct = request.headers.get("content-type") || "";
    if (ct.includes("application/json")) data = await request.json();
    else data = Object.fromEntries(await request.formData());
  } catch {
    return json({ ok: false, error: "invalid" }, 400);
  }

  // Bot traps: honeypot field + minimum fill time.
  if (data.website) return json({ ok: true });
  const started = Number(data.t || 0);
  if (started && Date.now() - started < 2500) return json({ ok: true });

  const f = {};
  for (const k of Object.keys(MAX)) f[k] = String(data[k] ?? "").trim().slice(0, MAX[k]);
  const lang = data.lang === "de" ? "de" : "tr";

  const errors = [];
  if (f.name.length < 2) errors.push("name");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email)) errors.push("email");
  if (f.message.length < 10) errors.push("message");
  if (!(data.consent === true || data.consent === "on" || data.consent === "true")) errors.push("consent");
  if (f.topic && !TOPICS.has(f.topic)) f.topic = "diger";
  if (errors.length) return json({ ok: false, error: "validation", fields: errors }, 422);

  if (!env.BREVO_API_KEY) {
    console.log("contact (dry-run, no BREVO_API_KEY)", { ...f, message: `${f.message.length} chars` });
    return json({ ok: true, dryRun: true });
  }

  const topicLabel = {
    seminer: "Seminer",
    danismanlik: "Kişisel danışmanlık",
    yatirim: "Yatırım / ev alımı",
    isbirligi: "İş birliği",
    diger: "Diğer",
  }[f.topic || "diger"];

  const ip = request.headers.get("cf-connecting-ip") || "";
  const country = request.cf?.country || "";
  const when = new Date().toLocaleString("de-DE", { timeZone: "Europe/Berlin" });

  const rows = [
    ["İsim", f.name],
    ["E-posta", f.email],
    ["Telefon", f.phone || "–"],
    ["Konu", topicLabel],
    ["Dil", lang.toUpperCase()],
    ["Zaman", `${when} (Berlin)`],
    ["Ülke", country || "–"],
  ];
  const html = `<div style="font-family:system-ui,sans-serif;max-width:640px">
<h2 style="margin:0 0 12px">Yeni iletişim mesajı – almanyada-emlak.com</h2>
<table style="border-collapse:collapse;width:100%">${rows
    .map(([k, v]) => `<tr><td style="padding:6px 10px;color:#666;width:120px">${k}</td><td style="padding:6px 10px"><b>${esc(v)}</b></td></tr>`)
    .join("")}</table>
<div style="margin-top:16px;padding:14px;background:#f5f3ee;border-radius:8px;white-space:pre-wrap">${esc(f.message)}</div>
<p style="color:#999;font-size:12px;margin-top:16px">"Yanıtla" ile doğrudan gönderene cevap verebilirsin.</p></div>`;
  const text = rows.map(([k, v]) => `${k}: ${v}`).join("\n") + `\n\n${f.message}`;

  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": env.BREVO_API_KEY, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: { email: env.MAIL_FROM, name: env.MAIL_FROM_NAME },
      to: [{ email: env.CONTACT_TO }],
      replyTo: { email: f.email, name: f.name },
      subject: `İletişim: ${f.name} – ${topicLabel}`,
      htmlContent: html,
      textContent: text,
      tags: ["site-contact"],
      headers: { "X-Contact-IP": ip },
    }),
  });

  if (!res.ok) {
    console.error("brevo error", res.status, await res.text());
    return json({ ok: false, error: "send" }, 502);
  }
  return json({ ok: true });
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

function withSecurityHeaders(res) {
  const r = new Response(res.body, res);
  r.headers.set("x-content-type-options", "nosniff");
  r.headers.set("referrer-policy", "strict-origin-when-cross-origin");
  r.headers.set("permissions-policy", "camera=(), microphone=(), geolocation=()");
  r.headers.set("strict-transport-security", "max-age=31536000; includeSubDomains");
  r.headers.set(
    "content-security-policy",
    "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  );
  return r;
}
