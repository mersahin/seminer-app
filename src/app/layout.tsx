import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Seminer",
  description: "Seminer kayıt",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="tr" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-zinc-50 text-zinc-900">{children}</body>
    </html>
  );
}
