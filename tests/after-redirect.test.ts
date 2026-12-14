import { describe, expect, it } from "vitest";
import { afterMessage, afterRedirectUrl, describeAfterRedirect, parseAfterRedirect } from "../src/lib/after-redirect";

const ctx = { locale: "tr", title: "Almanya'da Ev Almak", consultantName: "Kamil Yılmaz" };

describe("seminer sonrası yönlendirme (4. kademe)", () => {
  it("telefon numarası wa.me linkine ve hazır mesaja dönüşür", () => {
    const u = new URL(afterRedirectUrl("0176 1234567", { ...ctx, firstName: "Ayşe", lastName: "Demir", code: "bakem4" })!);
    expect(u.host).toBe("wa.me");
    expect(u.pathname).toBe("/491761234567");
    expect(u.searchParams.get("text")).toBe(
      `Merhaba, ben Ayşe Demir. "Almanya'da Ev Almak" seminerine kayıtlıydım (danışman: Kamil Yılmaz, kod: bakem4). Bilgi almak istiyorum.`,
    );
  });

  it("kayıtsız ziyaretçi: danışman adı var, isim ve kod yok", () => {
    expect(afterMessage(ctx)).toBe(`Merhaba, "Almanya'da Ev Almak" seminerinden geliyorum (danışman: Kamil Yılmaz). Bilgi almak istiyorum.`);
    expect(afterMessage({ ...ctx, consultantName: null })).toBe(`Merhaba, "Almanya'da Ev Almak" seminerinden geliyorum. Bilgi almak istiyorum.`);
  });

  it("Almanca seminerde mesaj Almanca", () => {
    expect(afterMessage({ locale: "de", title: "Immobilien", consultantName: "Max", firstName: "Eva", code: "x1" })).toBe(
      "Hallo, ich bin Eva. Ich war zum Seminar „Immobilien“ angemeldet (Berater: Max, Code: x1) und hätte gern weitere Informationen.",
    );
  });

  it("+90 ve 0090 numaraları uluslararası kalır", () => {
    expect(afterRedirectUrl("+90 532 123 45 67", ctx)).toMatch(/^https:\/\/wa\.me\/905321234567\?text=/);
    expect(afterRedirectUrl("0090 532 123 45 67", ctx)).toMatch(/^https:\/\/wa\.me\/905321234567\?text=/);
  });

  it("metinsiz wa.me linkine mesaj eklenir, kendi metni olan ve başka linkler olduğu gibi kalır", () => {
    expect(new URL(afterRedirectUrl("https://wa.me/491761234567", ctx)!).searchParams.get("text")).toContain("Kamil Yılmaz");
    expect(afterRedirectUrl("https://wa.me/491761234567?text=Selam", ctx)).toBe("https://wa.me/491761234567?text=Selam");
    expect(afterRedirectUrl("https://example.com/iletisim", ctx)).toBe("https://example.com/iletisim");
  });

  it("boş veya bozuk değer: yönlendirme yok", () => {
    expect(afterRedirectUrl(null, ctx)).toBeNull();
    expect(afterRedirectUrl("  ", ctx)).toBeNull();
    expect(afterRedirectUrl("123", ctx)).toBeNull();
  });

  it("admin girişi doğrulanır", () => {
    expect(parseAfterRedirect("")).toEqual({ value: null });
    expect(parseAfterRedirect(" +49 176 1234567 ")).toEqual({ value: "+49 176 1234567" });
    expect(parseAfterRedirect("https://wa.me/49176")).toEqual({ value: "https://wa.me/49176" });
    expect("error" in parseAfterRedirect("Betül")).toBe(true);
    expect("error" in parseAfterRedirect("12")).toBe(true);
    expect(describeAfterRedirect("0176 1234567")).toBe("WhatsApp +491761234567 (hazır mesajla)");
  });
});
