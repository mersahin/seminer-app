import { describe, expect, it } from "vitest";
import {
  base32Decode,
  base32Encode,
  codeForStep,
  generateRecoveryCodes,
  generateSecret,
  hashRecoveryCode,
  isRecoveryCodeShape,
  otpauthUri,
  qrSvg,
  stepAt,
  verifyTotp,
} from "@/lib/totp";

// RFC 6238 appendix B, SHA-1 seed "12345678901234567890" (last 6 of the 8-digit values).
const RFC_SECRET = base32Encode(new TextEncoder().encode("12345678901234567890"));

describe("totp", () => {
  it("base32 round-trips and matches the RFC seed", () => {
    expect(RFC_SECRET).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    const bytes = crypto.getRandomValues(new Uint8Array(20));
    expect(base32Decode(base32Encode(bytes))).toEqual(bytes);
    expect(generateSecret()).toMatch(/^[A-Z2-7]{32}$/);
  });

  it("produces the RFC 6238 test vectors", async () => {
    for (const [t, code] of [
      [59, "287082"],
      [1111111109, "081804"],
      [1111111111, "050471"],
      [1234567890, "005924"],
      [2000000000, "279037"],
    ] as const) {
      expect(await codeForStep(RFC_SECRET, stepAt(t * 1000))).toBe(code);
    }
  });

  it("accepts the neighbour steps, refuses reuse and garbage", async () => {
    const s = generateSecret();
    const now = Date.UTC(2026, 11, 15, 12, 0, 10);
    const cur = stepAt(now);
    expect(await verifyTotp(s, await codeForStep(s, cur), now)).toBe(cur);
    expect(await verifyTotp(s, await codeForStep(s, cur - 1), now)).toBe(cur - 1);
    expect(await verifyTotp(s, await codeForStep(s, cur + 1), now)).toBe(cur + 1);
    expect(await verifyTotp(s, await codeForStep(s, cur - 3), now)).toBeNull();
    const c = await codeForStep(s, cur);
    expect(await verifyTotp(s, c.slice(0, 3) + " " + c.slice(3), now)).toBe(cur);
    expect(await verifyTotp(s, c, now, cur)).toBeNull(); // replay
    expect(await verifyTotp(s, "12345", now)).toBeNull();
    expect(await verifyTotp(s, "abcdef", now)).toBeNull();
  });

  it("builds an otpauth URI and a QR SVG", () => {
    const uri = otpauthUri("ABC", "a@b.de", "Almanya'da Emlak Admin");
    expect(uri).toBe("otpauth://totp/Almanya'da%20Emlak%20Admin%3Aa%40b.de?secret=ABC&issuer=Almanya'da%20Emlak%20Admin&algorithm=SHA1&digits=6&period=30");
    expect(qrSvg(uri)).toMatch(/^<svg[\s\S]*<\/svg>$/);
  });

  it("recovery codes are unique, shaped and hash case/dash-insensitively", async () => {
    const codes = generateRecoveryCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const c of codes) expect(c).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
    expect(isRecoveryCodeShape(codes[0])).toBe(true);
    expect(isRecoveryCodeShape("123456")).toBe(false);
    expect(await hashRecoveryCode(codes[0].toUpperCase().replace(/-/g, " "))).toBe(await hashRecoveryCode(codes[0]));
  });
});
