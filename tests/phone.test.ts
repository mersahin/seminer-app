import { describe, expect, it } from "vitest";
import { formatPhone, maskPhone, normalizePhone } from "@/lib/phone";
import { waNumber } from "@/lib/whatsapp";

const e164 = (s: string) => {
  const r = normalizePhone(s);
  return r && r.ok ? r.e164 : r ? `ERR:${r.error}` : null;
};

describe("phone", () => {
  it("normalises German numbers", () => {
    expect(e164("0176 123 45 67")).toBe("+491761234567");
    expect(e164("+49 (0)176 1234567")).toBe("+491761234567");
    expect(e164("0049 176-1234567")).toBe("+491761234567");
    expect(e164("491761234567")).toBe("+491761234567");
    expect(e164("1761234567")).toBe("+491761234567");
    expect(e164("030 1234567")).toBe("+49301234567");
  });
  it("normalises Turkish numbers", () => {
    expect(e164("+90 532 123 45 67")).toBe("+905321234567");
    expect(e164("0090 0532 123 45 67")).toBe("+905321234567");
    expect(e164("5321234567")).toBe("+905321234567");
    expect(e164("905321234567")).toBe("+905321234567");
  });
  it("accepts other countries in E.164 range", () => {
    expect(e164("+43 664 1234567")).toBe("+436641234567");
  });
  it("rejects invalid input with a message", () => {
    expect(e164("")).toBeNull();
    expect(e164("abc")).toMatch(/^ERR:/);
    expect(e164("+90 532 123")).toMatch(/^ERR:Türkiye/);
    expect(e164("+49 12")).toMatch(/^ERR:Almanya/);
    expect(e164("12345")).toMatch(/^ERR:Ülke kodu/);
    expect(e164("+1234567890123456")).toMatch(/^ERR:/);
  });
  it("stays compatible with wa.me numbers", () => {
    for (const raw of ["0176 1234567", "+90 532 123 45 67", "+43 664 1234567"]) {
      const r = normalizePhone(raw);
      expect(r?.ok && waNumber(r.e164)).toBe(waNumber(raw));
    }
  });
  it("formats and masks", () => {
    expect(formatPhone("+905321234567")).toBe("+90 532 123 45 67");
    expect(formatPhone("+491761234567")).toBe("+49 176 1234567");
    expect(formatPhone("0176 alt")).toBe("0176 alt");
    expect(maskPhone("+491761234567")).toBe("+49•••••••567");
    expect(maskPhone("+491761234567")).not.toContain("1761234");
  });
});
