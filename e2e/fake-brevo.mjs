// Test inbox that stands in for the Brevo transactional API (POST /v3/smtp/email).
// Every email the app "sends" during e2e tests is stored in memory; specs read it back:
//   GET    /_emails?to=<address>   -> stored emails (newest last)
//   DELETE /_emails                -> clear the inbox
// Optional failure injection: POST /_fail { count } -> next <count> sends answer HTTP 500.
import http from "node:http";

const port = Number(process.env.FAKE_BREVO_PORT ?? 4010);
const emails = [];
let failNext = 0;
let seq = 0;

const readBody = (req) =>
  new Promise((resolve) => {
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", () => resolve(data));
  });

const json = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};

http
  .createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", `http://localhost:${port}`);
    if (req.method === "POST" && url.pathname === "/v3/smtp/email") {
      const raw = await readBody(req);
      if (req.headers["api-key"] !== (process.env.BREVO_API_KEY ?? "e2e-brevo-key")) return json(res, 401, { message: "bad api-key" });
      if (failNext > 0) {
        failNext--;
        return json(res, 500, { message: "injected failure" });
      }
      const body = JSON.parse(raw);
      const messageId = `<e2e-${++seq}@fake-brevo>`;
      emails.push({ messageId, receivedAt: new Date().toISOString(), ...body });
      return json(res, 201, { messageId });
    }
    if (url.pathname === "/_emails" && req.method === "GET") {
      const to = url.searchParams.get("to")?.toLowerCase();
      return json(res, 200, to ? emails.filter((e) => e.to?.some((r) => r.email.toLowerCase() === to)) : emails);
    }
    if (url.pathname === "/_emails" && req.method === "DELETE") {
      emails.length = 0;
      return json(res, 200, { ok: true });
    }
    if (url.pathname === "/_fail" && req.method === "POST") {
      failNext = Number(JSON.parse((await readBody(req)) || "{}").count ?? 1);
      return json(res, 200, { ok: true });
    }
    if (url.pathname === "/_health") return json(res, 200, { ok: true });
    // Stand-in for external targets (meeting, booking, fallback links) so redirects can be followed.
    if (url.pathname.startsWith("/stub/")) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(`<!doctype html><title>stub</title><h1>Stub ${url.pathname}</h1>`);
    }
    json(res, 404, { message: "not found" });
  })
  .listen(port, () => console.log(`fake brevo listening on :${port}`));
