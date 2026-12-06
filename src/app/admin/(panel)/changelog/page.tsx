import { CHANGELOG_MD } from "@/lib/changelog.generated";
import { formatDayTr, parseChangelog, type ChangeItem, type Inline } from "@/lib/changelog";

export const metadata = { title: "Yenilikler" };

const REPO = "https://github.com/mersahin/seminer-app";

function Text({ parts }: { parts: Inline[] }) {
  return (
    <>
      {parts.map((p, i) =>
        p.kind === "bold" ? (
          <strong key={i} className="font-semibold text-ink">{p.value}</strong>
        ) : p.kind === "code" ? (
          <code key={i} className="rounded bg-ink/5 px-1 py-0.5 text-[0.85em]">{p.value}</code>
        ) : p.kind === "issue" ? (
          <a key={i} href={`${REPO}/issues/${p.value}`} target="_blank" rel="noreferrer" className="text-terra underline-offset-2 hover:underline">#{p.value}</a>
        ) : (
          <span key={i}>{p.value}</span>
        ),
      )}
    </>
  );
}

function Items({ items, nested = false }: { items: ChangeItem[]; nested?: boolean }) {
  return (
    <ul className={nested ? "mt-2 space-y-1.5 border-l border-ink/10 pl-4" : "space-y-3"}>
      {items.map((it, i) => (
        <li key={i} className={nested ? "text-sm text-ink/75" : "text-[15px] leading-relaxed text-ink/80"}>
          <Text parts={it.inline} />
          {it.children.length > 0 && <Items items={it.children} nested />}
        </li>
      ))}
    </ul>
  );
}

export default function ChangelogPage() {
  const days = parseChangelog(CHANGELOG_MD);
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="font-display text-3xl font-semibold text-ink">Yenilikler</h1>
      <p className="mt-1 text-sm text-ink/60">Canlıya alınan her değişiklik. Tarihler Almanya saatiyle, en yenisi üstte.</p>
      <div className="mt-8 space-y-6">
        {days.map((d, i) => (
          <section key={d.date} className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-ink/5">
            <h2 className="mb-4 flex items-center gap-3 font-display text-lg font-semibold text-ink">
              {formatDayTr(d.date)}
              {i === 0 && <span className="rounded-full bg-terra/10 px-2 py-0.5 text-xs font-medium text-terra">En yeni</span>}
            </h2>
            <Items items={d.items} />
          </section>
        ))}
      </div>
    </div>
  );
}
