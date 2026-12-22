import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Simulador de Partidas de Futebol",
  description: "Simulação de futebol com overall, táticas e escalações",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // extensões do navegador costumam injetar atributos em <html>/<body> antes da hidratação
    <html lang="pt-BR" className={`${geistSans.variable} ${geistMono.variable}`} suppressHydrationWarning>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
