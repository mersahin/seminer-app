"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { logoutAction } from "@/app/admin/actions";
import { BrandMark } from "@/components/BrandMark";

type Item = { href: string; label: string; active: (p: string) => boolean; superadmin?: boolean };
type Section = Item & { children?: Item[] };

const under = (...prefixes: string[]) => (p: string) => prefixes.some((x) => p === x || p.startsWith(x + "/"));

/**
 * Admin navigation, grouped into six sections. Sections with several pages
 * (E-postalar, Yönetim) show their pages as tabs in a second row.
 * Labels never wrap: every label is whitespace-nowrap. From lg the sections sit in the bar; between
 * lg and xl the secondary links (Yenilikler, Siteyi gör, Çıkış) move into the "Menü" panel, and below
 * lg the sections go there too. The e-mail only shows from 2xl.
 */
const SECTIONS: Section[] = [
  { href: "/admin", label: "Seminerler", active: (p) => p === "/admin" || under("/admin/seminars")(p) },
  { href: "/admin/consultants", label: "Danışmanlar", active: under("/admin/consultants") },
  { href: "/admin/leads", label: "Leadler", active: under("/admin/leads") },
  { href: "/admin/inbox", label: "Gelen kutusu", active: under("/admin/inbox") },
  {
    href: "/admin/emails",
    label: "E-postalar",
    active: under("/admin/emails"),
    children: [
      { href: "/admin/emails", label: "Şablonlar", active: (p) => p === "/admin/emails" || under("/admin/emails/edit")(p) },
      { href: "/admin/emails/sent", label: "Gönderilenler", active: under("/admin/emails/sent") },
    ],
  },
  {
    href: "/admin/settings",
    label: "Yönetim",
    active: under("/admin/settings", "/admin/users", "/admin/logs", "/admin/backups"),
    children: [
      { href: "/admin/settings", label: "Ayarlar", active: under("/admin/settings") },
      { href: "/admin/users", label: "Adminler", active: under("/admin/users"), superadmin: true },
      { href: "/admin/logs", label: "Sistem durumu", active: under("/admin/logs"), superadmin: true },
      { href: "/admin/backups", label: "Yedekler", active: under("/admin/backups"), superadmin: true },
    ],
  },
];

function Badge({ n }: { n: number }) {
  if (n <= 0) return null;
  return <span className="ml-1.5 inline-block rounded-full bg-gold px-1.5 py-0.5 text-[10px] font-bold text-ink">{n}</span>;
}

export function AdminNav({
  tenantName,
  email,
  isTest,
  isSuperadmin,
  unread,
}: {
  tenantName: string;
  email: string;
  isTest: boolean;
  isSuperadmin: boolean;
  unread: number;
}) {
  const pathname = usePathname() ?? "/admin";
  // The mobile menu stays open only on the page where it was opened, so it closes after navigating.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;

  const visible = (i: Item) => !i.superadmin || isSuperadmin;
  const current = SECTIONS.find((s) => s.active(pathname));
  const tabs = (current?.children ?? []).filter(visible);
  const changelogActive = under("/admin/changelog")(pathname);

  const topLink = (active: boolean) =>
    `whitespace-nowrap rounded-md px-3 py-1.5 transition-colors ${active ? "bg-white/15 font-semibold text-cream" : "text-cream/75 hover:bg-white/10 hover:text-cream"}`;

  return (
    <header className="bg-ink text-cream">
      <div className="mx-auto flex max-w-7xl items-center gap-2 px-5 py-2.5 text-sm">
        <Link href="/admin" className="mr-3 flex min-w-0 items-center gap-2 whitespace-nowrap">
          <BrandMark className="h-7 w-7 shrink-0" />
          <span className="min-w-0 truncate font-display text-base font-semibold">{tenantName}</span>
          <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-cream/70">Admin</span>
          {isTest && <span className="rounded bg-gold px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-ink">Test</span>}
        </Link>

        {/* Desktop: sections */}
        <nav aria-label="Ana menü" className="hidden shrink-0 items-center gap-0.5 lg:flex">
          {SECTIONS.map((s) => (
            <Link key={s.href} href={s.href} className={topLink(s === current)} aria-current={s === current ? "page" : undefined}>
              {s.label}
              {s.href === "/admin/inbox" && <Badge n={unread} />}
            </Link>
          ))}
        </nav>

        {/* Desktop: secondary links + account */}
        <div className="ml-auto hidden min-w-0 items-center gap-0.5 xl:flex">
          <Link href="/admin/changelog" className={topLink(changelogActive)}>Yenilikler</Link>
          <Link href="/" target="_blank" className={topLink(false)}>Siteyi gör ↗</Link>
          <span className="mx-1.5 h-5 w-px bg-white/20" aria-hidden="true" />
          <span className="hidden min-w-0 max-w-48 truncate text-cream/50 2xl:inline" title={email}>{email}</span>
          <form action={logoutAction}>
            <button className={topLink(false)}>Çıkış</button>
          </form>
        </div>

        {/* Mobile: inbox shortcut + menu toggle */}
        <div className="ml-auto flex shrink-0 items-center gap-1 xl:hidden">
          {unread > 0 && (
            <Link href="/admin/inbox" className={`lg:hidden ${topLink(false)}`} aria-label={`Gelen kutusu, ${unread} okunmamış`}>
              ✉<Badge n={unread} />
            </Link>
          )}
          <button
            type="button"
            onClick={() => setOpenOn(open ? null : pathname)}
            aria-expanded={open}
            aria-controls="admin-mobile-menu"
            className="flex items-center gap-1.5 whitespace-nowrap rounded-md border border-white/20 px-3 py-[5px] text-cream hover:bg-white/10"
          >
            <span aria-hidden="true" className="text-base leading-none">{open ? "✕" : "☰"}</span>
            Menü
          </button>
        </div>
      </div>

      {/* Mobile: full menu, grouped */}
      {open && (
        <nav id="admin-mobile-menu" aria-label="Ana menü" className="border-t border-white/10 xl:hidden">
          <ul className="mx-auto max-w-7xl space-y-1 px-5 py-3 text-base">
            {SECTIONS.map((s) => {
              const kids = (s.children ?? []).filter(visible);
              return (
                <li key={s.href} className="lg:hidden">
                  {kids.length > 1 ? (
                    <>
                      <div className="px-3 pb-1 pt-3 text-xs font-semibold uppercase tracking-wider text-cream/50">{s.label}</div>
                      <ul className="space-y-1">
                        {kids.map((k) => (
                          <li key={k.href}>
                            <Link href={k.href} className={`block ${topLink(k.active(pathname))}`}>{k.label}</Link>
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : (
                    <Link href={s.href} className={`block ${topLink(s === current)}`}>
                      {s.label}
                      {s.href === "/admin/inbox" && <Badge n={unread} />}
                    </Link>
                  )}
                </li>
              );
            })}
            <li className="mt-3 border-t border-white/10 pt-3 lg:mt-0 lg:border-t-0 lg:pt-0">
              <Link href="/admin/changelog" className={`block ${topLink(changelogActive)}`}>Yenilikler</Link>
            </li>
            <li>
              <Link href="/" target="_blank" className={`block ${topLink(false)}`}>Siteyi gör ↗</Link>
            </li>
            <li className="flex items-center justify-between gap-3 px-3 pt-2">
              <span className="truncate text-sm text-cream/50">{email}</span>
              <form action={logoutAction}>
                <button className="rounded-md border border-white/20 px-3 py-1.5 text-sm text-cream hover:bg-white/10">Çıkış</button>
              </form>
            </li>
          </ul>
        </nav>
      )}

      {/* Section tabs (desktop and mobile) */}
      {tabs.length > 1 && (
        <div className="border-t border-white/10 bg-ink-soft/40">
          <nav aria-label={`${current?.label} menüsü`} className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-5 text-sm max-sm:[mask-image:linear-gradient(to_right,black_85%,transparent)]">
            {tabs.map((t) => {
              const on = t.active(pathname);
              return (
                <Link
                  key={t.href}
                  href={t.href}
                  aria-current={on ? "page" : undefined}
                  className={`whitespace-nowrap border-b-2 px-3 py-2 ${on ? "border-gold font-semibold text-cream" : "border-transparent text-cream/70 hover:text-cream"}`}
                >
                  {t.label}
                </Link>
              );
            })}
          </nav>
        </div>
      )}
    </header>
  );
}
