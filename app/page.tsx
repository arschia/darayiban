"use client";

import type { Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { AuthScreen } from "./auth-screen";
import { FinanceApp } from "./finance-app";
import { MobilletPanel } from "./mobillet-panel";
import { supabase } from "../lib/supabase";

function SplashScreen() {
  return (
    <main className="app-loading" dir="rtl">
      <div className="brand-mark" aria-hidden="true"><span /><span /><span /></div>
      <strong>دارایی‌بان</strong>
      <span>در حال آماده‌سازی فضای مالی...</span>
    </main>
  );
}

export default function Home() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [mobilletTest, setMobilletTest] = useState(false);

  useEffect(() => {
    (window as Window & { __hydrated?: boolean }).__hydrated = true;
    document.getElementById("darayiban-boot-watchdog")?.remove();
    let active = true;
    const timeout = window.setTimeout(() => {
      if (active) setLoading(false);
    }, 1500);

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        window.clearTimeout(timeout);
        setSession(data.session);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        window.clearTimeout(timeout);
        setLoading(false);
      });

    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      window.clearTimeout(timeout);
      setSession(nextSession);
      setLoading(false);
    });

    return () => {
      active = false;
      window.clearTimeout(timeout);
      data.subscription.unsubscribe();
    };
  }, []);

  if (loading) return <SplashScreen />;
  if (mobilletTest && !session) {
    return (
      <main className="data-view academy-view" dir="rtl" style={{ maxWidth: "680px", margin: "2rem auto", padding: "1rem" }}>
        <button className="secondary-button small" onClick={() => setMobilletTest(false)} style={{ marginBottom: "1rem" }} type="button">
          بازگشت به صفحه ورود
        </button>
        <MobilletPanel testMode onSynced={async () => {}} />
      </main>
    );
  }
  if (!session) return <AuthScreen onTestMobillet={() => setMobilletTest(true)} />;
  return <FinanceApp key={session.user.id} session={session} />;
}
