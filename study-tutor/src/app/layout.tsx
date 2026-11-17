import type { Metadata } from "next";
import { Inter, Noto_Sans_Devanagari } from "next/font/google";
import "katex/dist/katex.min.css";
import "./globals.css";
import Sidebar from "@/components/Sidebar";

// Self-hosted at build time by next/font. Inter keeps Latin looking the same;
// Noto Sans Devanagari is a fallback so Hindi answers never render as tofu
// boxes on devices that ship no Devanagari font.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const devanagari = Noto_Sans_Devanagari({ subsets: ["devanagari"], variable: "--font-devanagari", display: "swap" });

export const metadata: Metadata = {
  title: "Abhyas AI — Competitive Exam Tutor",
  description: "AI tutor, chapter library, flashcards and study plans for SSC, RRB, Banking and UPSC aspirants.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark bg-slate-950">
      <body className={`${inter.variable} ${devanagari.variable} text-slate-100 bg-slate-950 antialiased`}>
        <div className="flex flex-col md:flex-row h-dvh w-full overflow-hidden bg-slate-950">
          <Sidebar />
          <main className="flex-1 min-w-0 min-h-0 overflow-y-auto bg-slate-950 relative">
            {children}
          </main>
        </div>
      </body>
    </html>
  );
}