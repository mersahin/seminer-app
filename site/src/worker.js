import { EmailMessage } from "cloudflare:email";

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

  const subject = `İletişim: ${f.name} – ${topicLabel}`;
  const viaBrevo = async () => {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": env.BREVO_API_KEY, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: { email: env.MAIL_FROM, name: env.MAIL_FROM_NAME },
        to: env.CONTACT_TO.split(",").map((e) => ({ email: e.trim() })),
        replyTo: { email: f.email, name: f.name },
        subject,
        htmlContent: html,
        textContent: text,
        tags: ["site-contact"],
      }),
    });
    if (!res.ok) throw new Error(`brevo ${res.status} ${await res.text()}`);
  };
  // Cloudflare Email Routing: only verified destination addresses.
  const viaCloudflare = async () => {
    for (const to of env.CONTACT_TO.split(",").map((e) => e.trim())) {
      const raw = buildMime({ from: env.CF_MAIL_FROM, fromName: env.MAIL_FROM_NAME, to, replyTo: f.email, subject, text, html });
      await env.MAILER.send(new EmailMessage(env.CF_MAIL_FROM, to, raw));
    }
  };
  if (!env.BREVO_API_KEY && !env.MAILER) {
    console.log("contact (dry-run, no mailer)", { ...f, message: `${f.message.length} chars` });
    return json({ ok: true, dryRun: true });
  }
  try {
    if (env.BREVO_API_KEY) {
      try {
        await viaBrevo();
      } catch (err) {
        console.error("brevo failed, falling back to Cloudflare", String(err));
        if (!env.MAILER) throw err;
        await viaCloudflare();
      }
    } else {
      await viaCloudflare();
    }
  } catch (err) {
    console.error("send failed", String(err));
    return json({ ok: false, error: "send" }, 502);
  }
  return json({ ok: true });
}

function b64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/.{1,76}/g, "$&\r\n").trim();
}
function encWord(str) {
  return `=?UTF-8?B?${btoa(String.fromCharCode(...new TextEncoder().encode(str)))}?=`;
}
function buildMime({ from, fromName, to, replyTo, subject, text, html }) {
  const boundary = "b" + crypto.randomUUID().replace(/-/g, "");
  const domain = from.split("@")[1];
  return [
    `From: ${encWord(fromName)} <${from}>`,
    `To: <${to}>`,
    `Reply-To: <${replyTo.replace(/[\r\n<>]/g, "")}>`,
    `Subject: ${encWord(subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomUUID()}@${domain}>`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    b64(text),
    `--${boundary}`,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    b64(html),
    `--${boundary}--`,
    "",
  ].join("\r\n");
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
