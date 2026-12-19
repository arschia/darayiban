"use client";

import Link from "next/link";
import { useEffect } from "react";
import { MobilletPanel } from "../mobillet-panel";

export default function MobilletTestPage() {
  useEffect(() => {
    (window as Window & { __hydrated?: boolean }).__hydrated = true;
    document.getElementById("darayiban-boot-watchdog")?.remove();
  }, []);

  return (
    <main className="data-view academy-view" dir="rtl" style={{ maxWidth: "680px", margin: "2rem auto", padding: "1rem" }}>
      <Link className="secondary-button small" href="/" style={{ display: "inline-flex", marginBottom: "1rem" }}>
        بازگشت به صفحه اصلی
      </Link>
      <MobilletPanel testMode onSynced={async () => {}} />
    </main>
  );
}
