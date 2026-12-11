import { describe, expect, it } from "vitest";
import { checkSenderDomain } from "@/lib/maildns";

function fakeDns(records: Record<string, { type: number; data: string }[]>): typeof fetch {
  return (async (url: string) => {
    const name = new URL(url).searchParams.get("name")!;
    return new Response(JSON.stringify({ Answer: records[name] ?? [] }));
  }) as unknown as typeof fetch;
}

describe("checkSenderDomain", () => {
  it("flags a sender domain that Brevo cannot sign for", async () => {
    const r = await checkSenderDomain("info@example.org", "seminer.example.com", fakeDns({ "example.org": [{ type: 16, data: '"v=spf1 a mx ~all"' }] }));
    expect(r.find((c) => c.id === "domain")?.ok).toBe(false);
    expect(r.find((c) => c.id === "dkim")?.ok).toBe(false);
    expect(r.find((c) => c.id === "brevo_code")?.ok).toBe(false);
  });
  it("passes an authenticated domain", async () => {
    const d = "example.com";
    const r = await checkSenderDomain(`seminer@${d}`, `seminer.${d}`, fakeDns({
      [d]: [{ type: 16, data: '"brevo-code:abc123"' }, { type: 16, data: '"v=spf1 include:spf.brevo.com ~all"' }],
      [`brevo1._domainkey.${d}`]: [{ type: 5, data: "b1.example-com.dkim.brevo.com." }],
      [`brevo2._domainkey.${d}`]: [{ type: 5, data: "b2.example-com.dkim.brevo.com." }],
      [`_dmarc.${d}`]: [{ type: 16, data: '"v=DMARC1; p=none; rua=mailto:rua@dmarc.brevo.com"' }],
    }));
    expect(r.every((c) => c.ok)).toBe(true);
  });
  it("rejects free mailboxes", async () => {
    const r = await checkSenderDomain("someone@gmail.com", "seminer.example.com", fakeDns({}));
    expect(r[0].ok).toBe(false);
  });
});
