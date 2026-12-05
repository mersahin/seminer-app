import { ImageResponse } from "next/og";
import { FRAUNCES_600_B64 } from "./og-font";
import { formatInZone } from "./time";

/** Serve an admin-provided image instead of the generated one, if it loads. */
export async function customImage(url: string | null | undefined): Promise<Response | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { cf: { cacheTtl: 3600 } } as RequestInit);
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !type.startsWith("image/")) return null;
    return new Response(res.body, { headers: { "content-type": type, "cache-control": "public, max-age=3600" } });
  } catch {
    return null;
  }
}

export const OG_SIZE = { width: 1200, height: 630 };

let fontData: ArrayBuffer | null = null;
function font() {
  if (!fontData) {
    const buf = Buffer.from(FRAUNCES_600_B64, "base64");
    fontData = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  }
  return fontData;
}

/** Branded share image: brand, title, date, call to action. */
export function brandOgImage(opts: { brand: string; title: string; subtitle?: string; date?: Date; timeZone?: string; inviter?: string }) {
  const { brand, title, subtitle, date, timeZone = "Europe/Berlin", inviter } = opts;
  const when = date ? `${formatInZone(date, timeZone)} · Almanya saati` : null;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#14213d", color: "#faf6ef", fontFamily: "Fraunces", position: "relative" }}>
        <div style={{ position: "absolute", right: -120, top: -120, width: 520, height: 520, borderRadius: 520, background: "linear-gradient(135deg, #d9a441, #c8553d)", opacity: 0.9 }} />
        <div style={{ position: "absolute", right: 90, bottom: 70, display: "flex" }}>
          <svg width="300" height="240" viewBox="0 0 300 240">
            <path d="M20 230 V110 L110 40 L200 110 V230 Z" fill="none" stroke="#faf6ef" strokeWidth="6" strokeLinejoin="round" />
            <path d="M200 230 V150 L250 112 L300 150 V230" fill="none" stroke="#faf6ef" strokeWidth="6" strokeLinejoin="round" />
            <rect x="45" y="135" width="40" height="36" rx="4" fill="#d9a441" />
            <rect x="135" y="135" width="40" height="36" rx="4" fill="#d9a441" />
            <path d="M92 230 V186 A18 18 0 0 1 128 186 V230" fill="none" stroke="#faf6ef" strokeWidth="6" />
          </svg>
        </div>
        <div style={{ display: "flex", flexDirection: "column", padding: "64px 72px", width: 820, height: "100%" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 34 }}>
            <svg width="52" height="52" viewBox="0 0 40 40">
              <rect width="40" height="40" rx="11" fill="#faf6ef" />
              <path d="M10 29 V19 L20 11 L30 19 V29" fill="none" stroke="#14213d" strokeWidth="2.6" strokeLinejoin="round" />
              <rect x="17" y="21" width="6" height="8" rx="1.5" fill="#d9a441" />
            </svg>
            {brand}
          </div>
          <div style={{ display: "flex", marginTop: 40, fontSize: 24, letterSpacing: 4, color: "#d9a441", textTransform: "uppercase" }}>
            {subtitle ?? "Ücretsiz canlı online seminer"}
          </div>
          <div style={{ display: "flex", marginTop: 16, fontSize: title.length > 60 ? 54 : 66, lineHeight: 1.08 }}>{title}</div>
          <div style={{ display: "flex", flexDirection: "column", marginTop: "auto", gap: 14 }}>
            {when && <div style={{ display: "flex", fontSize: 26, color: "#faf6ef" }}>{when}</div>}
            {inviter && <div style={{ display: "flex", fontSize: 26, color: "rgba(250,246,239,0.7)" }}>Davet eden: {inviter}</div>}
            <div style={{ display: "flex" }}>
              <div style={{ display: "flex", background: "#c8553d", color: "#fff", fontSize: 28, padding: "14px 28px", borderRadius: 14 }}>Ücretsiz yerini ayır →</div>
            </div>
          </div>
        </div>
      </div>
    ),
    { ...OG_SIZE, fonts: [{ name: "Fraunces", data: font(), weight: 600, style: "normal" }] },
  );
}
