/** Content width wrapper for simple public pages (header/footer come from the layout). */
export function PublicShell({ locale = "tr", children, wide = false }: { locale?: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <main lang={locale} className={`mx-auto w-full px-5 py-10 sm:py-14 ${wide ? "max-w-6xl" : "max-w-2xl"}`}>
      {children}
    </main>
  );
}
