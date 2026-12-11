import type { Metadata } from "next";
import { Inter, Be_Vietnam_Pro } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const beVietnam = Be_Vietnam_Pro({
  subsets: ["vietnamese", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-be-vietnam",
});

export const metadata: Metadata = {
  title: "Zalo Tool VIP PRO — SaaS Management Dashboard",
  description: "Nền tảng quản lý nhóm, bạn bè, thành viên và thông báo Zalo chuyên nghiệp",
  icons: {
    icon: "/logo.jpg",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className={`dark ${inter.variable} ${beVietnam.variable}`} suppressHydrationWarning>
      <body className="font-sans antialiased selection:bg-blue-600/20 selection:text-blue-400">
        {children}
      </body>
    </html>
  );
}
