import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "META5FT ㅣ CFD 거래 서비스",
  description: "",
  openGraph: { title: "META5FT ㅣ CFD 거래 서비스", description: "", siteName: "META5FT" },
  twitter: { card: "summary", title: "META5FT ㅣ CFD 거래 서비스", description: "" },
  icons: { icon: "/assets/brand/meta5ft-logo.svg" },
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="ko"><body>{children}</body></html>;
}
