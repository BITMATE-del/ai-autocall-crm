import MemberActivityTracker from "@/components/MemberActivityTracker";
import type { Metadata } from "next";
import "./globals.css";
const title="META5FT | 주식 · CFD 거래 서비스";
const description="META5FT 공식 거래 서비스. 주식과 CFD 시장 정보 및 계정 서비스를 확인하세요.";
export const metadata: Metadata = {
  metadataBase: new URL("https://hfm-cfd.co.kr"),
  title,
  description,
  alternates: { canonical: "/" },
  openGraph: {
    type:"website",
    locale:"ko_KR",
    url:"https://hfm-cfd.co.kr",
    title,
    description,
    siteName:"META5FT",
    images:[{url:"/opengraph-image?v=logo-20261204",width:1200,height:630,alt:"META5FT 공식 로고"}],
  },
  twitter: {
    card:"summary_large_image",
    title,
    description,
    images:["/opengraph-image?v=logo-20261204"],
  },
  icons: { icon: "/assets/brand/meta5ft-logo.svg" },
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="ko"><body><MemberActivityTracker/>{children}</body></html>;
}
