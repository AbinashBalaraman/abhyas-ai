import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "katex/dist/katex.min.css";
import "./globals.css";
import Sidebar from "@/components/Sidebar";

const inter = Inter({ subsets: ["latin"] });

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
      <body className={`${inter.className} text-slate-100 bg-slate-950 antialiased`}>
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