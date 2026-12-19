"use client";

import Link from "next/link";
import { MobilletPanel } from "../mobillet-panel";

export default function MobilletTestPage() {
  return (
    <main className="data-view academy-view" dir="rtl" style={{ maxWidth: "680px", margin: "2rem auto", padding: "1rem" }}>
      <Link className="secondary-button small" href="/" style={{ display: "inline-flex", marginBottom: "1rem" }}>
        بازگشت به صفحه اصلی
      </Link>
      <MobilletPanel testMode onSynced={async () => {}} />
    </main>
  );
}
