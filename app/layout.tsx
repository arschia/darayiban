import type { Metadata, Viewport } from "next";
import "@fontsource-variable/vazirmatn";
import { getSiteUrl } from "../lib/site-url";
import { PwaRegister } from "./pwa-register";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: "دارایی‌بان | دستیار مالی شخصی",
  description: "مدیریت فارسی تراکنش‌ها، بودجه، بدهی‌ها و دارایی‌ها در یک اپ امن و ساده.",
  applicationName: "دارایی‌بان",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "دارایی‌بان",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    shortcut: "/favicon.svg",
    apple: [
      { url: "/apple-touch-icon.png", sizes: "192x192", type: "image/png" },
    ],
  },
  openGraph: {
    type: "website",
    locale: "fa_IR",
    title: "دارایی‌بان | دستیار مالی شخصی",
    description: "تراکنش‌ها، بودجه، بدهی‌ها و دارایی‌هایت را یک‌جا مدیریت کن.",
    url: "/",
    siteName: "دارایی‌بان",
  },
  twitter: {
    card: "summary_large_image",
    title: "دارایی‌بان | دستیار مالی شخصی",
    description: "تراکنش‌ها، بودجه، بدهی‌ها و دارایی‌هایت را یک‌جا مدیریت کن.",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f3f6ff" },
    { media: "(prefers-color-scheme: dark)", color: "#050b18" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

const bootWatchdogScript = `try{setTimeout(function(){if(window.__hydrated)return;var id="darayiban-boot-watchdog";if(document.getElementById(id))return;var el=document.createElement("div");el.id=id;el.setAttribute("dir","rtl");el.style.cssText="position:fixed;bottom:16px;left:16px;right:16px;z-index:99999;max-width:640px;margin:0 auto;padding:14px 16px;border-radius:12px;background:#1e293b;color:#f8fafc;border:1px solid #475569;font-family:sans-serif;font-size:13px;line-height:1.7;box-shadow:0 12px 30px rgba(0,0,0,0.35)";el.innerHTML="<strong>بارگذاری جاوااسکریپت در مرورگر کامل نشد.</strong><ul style='margin:6px 0 0;padding-right:18px'><li>کنسول DevTools (کلید F12) و تب Network را برای خطا بررسی کن.</li><li>در تب Application بخش Storage گزینه Clear site data را برای localhost بزن.</li><li>در بخش Service Workers تمام سرویس‌ورکرهای ثبت‌شده را Unregister کن و صفحه را با Ctrl+Shift+R بازخوانی کن.</li></ul>";(document.body||document.documentElement).appendChild(el);},6000)}catch{}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fa" dir="rtl" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `try{const saved=localStorage.getItem("darayiban-theme");document.documentElement.dataset.theme=saved==="dark"||saved==="light"?saved:"dark"}catch{}` }} />
        <script dangerouslySetInnerHTML={{ __html: bootWatchdogScript }} />
      </head>
      <body>
        <noscript>
          <div dir="rtl" style={{ padding: "1rem", textAlign: "center", background: "#fef2f2", color: "#991b1b" }}>
            برای اجرای دارایی‌بان، جاوااسکریپت مرورگر باید فعال باشد.
          </div>
        </noscript>
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
