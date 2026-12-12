// Seminer uptime monitor. Every 5 minutes: GET each target, alert by email after 2 consecutive
// failures, and once more when it recovers. State (per target) lives in KV.
// Recipients: KV key "alert_to" (JSON array), kept up to date by the app's ops cron.
import { EmailMessage } from "cloudflare:email";

const FAILS_BEFORE_ALERT = 2;
const TIMEOUT_MS = 10_000;
const SLOW_MS = 5_000;

function b64(s) {
  let bin = "";
  for (const b of new TextEncoder().encode(s)) bin += String.fromCharCode(b);
  return btoa(bin);
}

function mime(from, to, subject, text) {
  return [
    `From: Seminer Uptime <${from}>`,
    `To: <${to}>`,
    `Subject: =?UTF-8?B?${b64(subject)}?=`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomUUID()}@${from.split("@")[1]}>`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    b64(text).replace(/.{76}/g, "$&\r\n"),
  ].join("\r\n");
}

async function alert(env, subject, text) {
  const to = (await env.STATE.get("alert_to", "json")) ?? [];
  console.log(JSON.stringify({ level: "warn", msg: "uptime alert", subject, recipients: to.length }));
  for (const addr of to) {
    try {
      await env.ALERTS.send(new EmailMessage(env.ALERT_FROM, addr, mime(env.ALERT_FROM, addr, subject, text)));
    } catch (e) {
      console.error(JSON.stringify({ level: "error", msg: "alert send failed", error: String(e) }));
    }
  }
}

async function probe(t) {
  const t0 = Date.now();
  try {
    const res = await fetch(t.url, {
      headers: { "user-agent": "seminer-uptime/1", "cache-control": "no-cache" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: "manual",
    });
    const ms = Date.now() - t0;
    if (res.status >= 400) return { ok: false, ms, reason: `HTTP ${res.status}` };
    if (t.json) {
      const body = await res.json().catch(() => null);
      if (!body?.ok) return { ok: false, ms, reason: "health ok=false: veritabanına ulaşılamıyor (Neon limiti, kesinti veya Hyperdrive)" };
      if (t.maxCronAgeMin && typeof body.cronAgeMin === "number" && body.cronAgeMin > t.maxCronAgeMin) {
        return { ok: false, ms, reason: `zamanlanmış işler ${body.cronAgeMin} dakikadır çalışmıyor (hatırlatma e-postaları ve alarmlar durmuş olabilir)` };
      }
      return { ok: true, ms, version: body.version, slow: ms > SLOW_MS };
    }
    if (t.expect) {
      const text = await res.text();
      if (!text.includes(t.expect)) return { ok: false, ms, reason: "sayfa beklenen içeriği göstermiyor" };
    }
    return { ok: true, ms, slow: ms > SLOW_MS };
  } catch (e) {
    return { ok: false, ms: Date.now() - t0, reason: e?.name === "TimeoutError" ? `zaman aşımı (${TIMEOUT_MS / 1000} sn)` : String(e) };
  }
}

async function check(env) {
  const targets = JSON.parse(env.TARGETS);
  const results = await Promise.all(
    targets.map(async (t) => {
      const r = await probe(t);
      const key = `t:${t.url}`;
      const prev = (await env.STATE.get(key, "json")) ?? { fails: 0, down: false };
      const now = new Date().toISOString();
      if (!r.ok) {
        const fails = prev.fails + 1;
        const down = prev.down || fails >= FAILS_BEFORE_ALERT;
        if (down && !prev.down) {
          await alert(env, `🔴 ERİŞİLEMİYOR: ${t.name}`, `${t.url}\nSebep: ${r.reason}\nArdışık hata: ${fails}\nZaman: ${now}\n\nCloudflare > Workers > Logs ve Neon durumunu kontrol edin.`);
        }
        await env.STATE.put(key, JSON.stringify({ fails, down, since: prev.since ?? now, reason: r.reason }));
      } else {
        if (prev.down) await alert(env, `✅ Tekrar erişilebilir: ${t.name}`, `${t.url}\nKesinti başlangıcı: ${prev.since}\nDüzelme: ${now}\nYanıt süresi: ${r.ms} ms`);
        if (prev.fails || prev.down) await env.STATE.put(key, JSON.stringify({ fails: 0, down: false }));
      }
      return { name: t.name, ...r };
    }),
  );
  await env.STATE.put("last_run", JSON.stringify({ at: new Date().toISOString(), results }));
  console.log(JSON.stringify({ level: "info", msg: "uptime check", results }));
  return results;
}

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(check(env));
  },
  // No public route (workers_dev off); fetch is only for `wrangler dev`.
  async fetch(_req, env) {
    return Response.json(await check(env));
  },
};
