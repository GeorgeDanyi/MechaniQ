import type { Metadata } from "next";
import localFont from "next/font/local";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { cn } from "@/lib/utils";
import { ToastProvider } from "@/components/ui/toast-provider";
import { OfflineBanner } from "@/components/ui/offline-banner";

const font = Plus_Jakarta_Sans({
  subsets: ["latin", "latin-ext"],
  variable: "--font-sans",
  weight: ["400", "500", "600", "700"],
});
const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-mono",
  weight: "100 900",
});

export const metadata: Metadata = {
  title: {
    default: "MechaniQ - Autoservisní systém",
    template: "%s | MechaniQ",
  },
  description:
    "MechaniQ je moderní systém pro autoservisy: zakázky, kalendář, fakturace, SMS a přehledy výkonu.",
  openGraph: {
    title: "MechaniQ - Autoservisní systém",
    description:
      "Řízení autoservisu na jednom místě: zakázky, zákazníci, vozidla, kalendář, faktury a SMS.",
    type: "website",
    locale: "cs_CZ",
    siteName: "MechaniQ",
  },
  icons: {
    icon: "/icon.svg",
    shortcut: "/icon.svg",
    apple: "/icon.svg",
  },
};

export const dynamic = "force-dynamic";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="cs"
      className={cn(geistMono.variable)}
      suppressHydrationWarning={true}
    >
      <body
        className={cn(
          font.variable,
          "font-sans antialiased bg-white text-slate-900",
        )}
      >
        {children}
        <OfflineBanner />
        <ToastProvider />
      </body>
    </html>
  );
}
