import "./globals.css";
import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Racing Manager — gestão de automobilismo",
  description: "Comande sua equipe da Fórmula Base até a Fórmula Mundial.",
};

export const viewport: Viewport = { themeColor: "#1C222B", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        <link rel="preload" href="/fonts/Kanit-BlackItalic.woff2" as="font" type="font/woff2" crossOrigin="" />
        <link rel="preload" href="/fonts/Barlow-Regular.woff2" as="font" type="font/woff2" crossOrigin="" />
        <link rel="preload" href="/fonts/BarlowSemiCondensed-SemiBold.woff2" as="font" type="font/woff2" crossOrigin="" />
      </head>
      <body>{children}</body>
    </html>
  );
}
