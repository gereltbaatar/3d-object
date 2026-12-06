import type { Metadata } from "next";
import { IBM_Plex_Mono, Onest } from "next/font/google";
import { Toaster } from "@yusufceng1z/ding-react";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

const display = Onest({ variable: "--font-display", subsets: ["latin", "cyrillic", "cyrillic-ext"] });
const sans = Onest({ variable: "--font-body", subsets: ["latin", "cyrillic", "cyrillic-ext"] });
const mono = IBM_Plex_Mono({ variable: "--font-plex-mono", subsets: ["latin", "cyrillic", "cyrillic-ext"], weight: ["400", "500"] });

export const metadata: Metadata = {
  title: "3D Object Mapper",
  description: "Объектынхоо зургаас өрөөндөө байрлуулж болох 3D загвар бүтээгээрэй.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="mn"
      className={`${display.variable} ${sans.variable} ${mono.variable} h-full antialiased`}
    >
      <body className="min-h-full">
        <TooltipProvider delayDuration={200}>{children}</TooltipProvider>
        <Toaster theme="light" position="bottom-center" labels={{ region: "Мэдэгдэл", dismiss: "Мэдэгдлийг хаах" }} />
      </body>
    </html>
  );
}
