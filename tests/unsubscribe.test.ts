import { describe, expect, it } from "vitest";
import { afterNewRegistration, categoryOf, isSuppressed, normalizeChoice } from "@/lib/unsubscribe";
import { unsubscribeToken, verifyUnsubscribeToken } from "@/lib/unsubscribe-token";
import { ensureUnsubscribe, resolveTemplate, unsubscribeLinksHtml, wrapLayout } from "@/lib/email-templates";

const ID = "3f1c2a7e-0b4d-4c55-9a1e-2b3c4d5e6f70";
const SECRET = "x".repeat(40);

describe("email categories", () => {
  it("maps kinds to categories; the confirmation is transactional", () => {
    expect(categoryOf("confirmation")).toBeNull();
    expect(categoryOf("resend")).toBeNull();
    expect(categoryOf("reminder_5d")).toBe("reminders");
    expect(categoryOf("reminder_xab12")).toBe("reminders");
    expect(categoryOf("starting_now")).toBe("reminders");
    expect(categoryOf("reminder_waiting")).toBe("followup");
    expect(categoryOf("reminder_missed")).toBe("followup");
  });

  it("suppresses by category or all, never the confirmation", () => {
    expect(isSuppressed(["reminders"], "reminder_1h")).toBe(true);
    expect(isSuppressed(["reminders"], "reminder_missed")).toBe(false);
    expect(isSuppressed(["all"], "reminder_missed")).toBe(true);
    expect(isSuppressed(["all"], "confirmation")).toBe(false);
    expect(isSuppressed([], "reminder_1h")).toBe(false);
  });

  it("normalises choices", () => {
    expect(normalizeChoice(["reminders", "bogus"])).toEqual(["reminders"]);
    expect(normalizeChoice(["reminders", "followup", "updates"])).toEqual(["all"]);
    expect(normalizeChoice(["all", "reminders"])).toEqual(["all"]);
  });

  it("a new sign-up lifts reminder opt-outs but keeps news off unless ticked", () => {
    expect(afterNewRegistration(["all"], false)).toEqual(["updates"]);
    expect(afterNewRegistration(["all"], true)).toEqual([]);
    expect(afterNewRegistration(["reminders"], false)).toEqual([]);
  });
});

describe("unsubscribe token", () => {
  it("round-trips and rejects tampering", () => {
    const tok = unsubscribeToken(SECRET, ID);
    expect(tok.startsWith(ID)).toBe(true);
    expect(verifyUnsubscribeToken(SECRET, tok)).toBe(ID);
    expect(verifyUnsubscribeToken("y".repeat(40), tok)).toBeNull();
    expect(verifyUnsubscribeToken(SECRET, tok.slice(0, -1) + (tok.endsWith("A") ? "B" : "A"))).toBeNull();
    expect(verifyUnsubscribeToken(SECRET, "nonsense")).toBeNull();
  });
});

describe("footer", () => {
  it("default footer carries WhatsApp box and unsubscribe links", () => {
    const f = resolveTemplate("footer", "tr", {}, {});
    expect(f.html).toContain("{whatsapp_box}");
    expect(f.html).toContain("{unsubscribe_links}");
  });

  it("always keeps an unsubscribe link", () => {
    expect(ensureUnsubscribe("<p>Hi</p>")).toContain("{unsubscribe_links}");
    expect(ensureUnsubscribe('<a href="{unsubscribe_url}">x</a>')).toBe('<a href="{unsubscribe_url}">x</a>');
  });

  it("links leave a category and all", () => {
    const h = unsubscribeLinksHtml("tr", { all: "https://a/abonelik/t", category: "https://a/abonelik/t?c=reminders", categoryLabel: "Seminer hatırlatmaları" });
    expect(h).toContain("?c=reminders");
    expect(h).toContain("Tüm e-postalardan çık");
    expect(unsubscribeLinksHtml("de", { all: "https://a/x" })).toContain("Von allen E-Mails abmelden");
  });

  it("layout puts the footer above the legal links", () => {
    const html = wrapLayout("<p>BODY</p>", { text: "Footer", appUrl: "https://a", brand: "B", html: "<p>FOOT</p>" });
    expect(html.indexOf("BODY")).toBeLessThan(html.indexOf("FOOT"));
    expect(html.indexOf("FOOT")).toBeLessThan(html.indexOf("Impressum"));
  });
});
