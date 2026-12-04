import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "META5FT | CFD 모의투자",
  description: "META5FT 가상자금 기반 CFD 모의투자 서비스",
  icons: { icon: "/assets/brand/meta5ft-logo.svg" },
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="ko"><body>{children}</body></html>;
}
