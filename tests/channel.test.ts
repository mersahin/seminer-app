import { describe, expect, it } from "vitest";
import { channelFromTag, channelLabel, detectChannel, tagFromSearchParams } from "@/lib/channel";

const IG = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 334.0.4.32.98 (iPhone15,2; iOS 17_5; de_DE; de; scale=3.00; 1179x2556; 606434108)";
const FB = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/470.0.0.37.104;FBBV/123;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/17.5;FBSS/3;FBID/phone;FBLC/de_DE;FBOP/5]";
const TT = "Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36 musical_ly_2023405030 BytedanceWebview/d8a21c6";
const SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";

describe("detectChannel", () => {
  it("prefers an explicit tag on the link", () => {
    expect(detectChannel({ tag: "wa", userAgent: IG })).toBe("whatsapp");
    expect(detectChannel({ tag: "Instagram" })).toBe("instagram");
    expect(detectChannel({ tag: "facebook" })).toBe("facebook");
  });
  it("ignores unknown tags", () => {
    expect(channelFromTag("<script>")).toBeNull();
    expect(channelFromTag("")).toBeNull();
    expect(channelFromTag(undefined)).toBeNull();
    expect(detectChannel({ tag: "something", userAgent: SAFARI })).toBe("direct");
  });
  it("recognises in-app browsers", () => {
    expect(detectChannel({ userAgent: IG })).toBe("instagram");
    expect(detectChannel({ userAgent: FB })).toBe("facebook");
    expect(detectChannel({ userAgent: TT })).toBe("tiktok");
  });
  it("uses the referrer", () => {
    expect(detectChannel({ userAgent: SAFARI, referer: "android-app://com.whatsapp/" })).toBe("whatsapp");
    expect(detectChannel({ userAgent: SAFARI, referer: "https://l.instagram.com/" })).toBe("instagram");
    expect(detectChannel({ userAgent: SAFARI, referer: "https://lm.facebook.com/l.php?u=x" })).toBe("facebook");
    expect(detectChannel({ userAgent: SAFARI, referer: "https://www.google.com/" })).toBe("google");
    expect(detectChannel({ userAgent: SAFARI, referer: "https://t.co/abc" })).toBe("x");
    expect(detectChannel({ userAgent: SAFARI, referer: "https://example.org/blog" })).toBe("web");
  });
  it("treats our own pages and no signal as direct", () => {
    expect(detectChannel({ userAgent: SAFARI, referer: "https://seminer.almanyada-emlak.com/s/x", ownHost: "seminer.almanyada-emlak.com" })).toBe("direct");
    expect(detectChannel({ userAgent: SAFARI })).toBe("direct");
    expect(detectChannel({})).toBe("direct");
  });
  it("reads tags from k, src and utm_source", () => {
    expect(tagFromSearchParams({ k: "ig" })).toBe("ig");
    expect(tagFromSearchParams({ src: ["wa", "x"] })).toBe("wa");
    expect(tagFromSearchParams({ utm_source: "facebook" })).toBe("facebook");
    expect(tagFromSearchParams({})).toBeUndefined();
  });
  it("labels", () => {
    expect(channelLabel(null)).toBe("Ölçüm öncesi");
    expect(channelLabel("whatsapp")).toBe("WhatsApp");
  });
});
