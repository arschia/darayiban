"use client";

import type { Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { isNativeAndroidApp } from "../lib/android-sms";
import { supabase } from "../lib/supabase";
import { AuthScreen } from "./auth-screen";
import { BrandMark } from "./brand-mark";
import { FinanceApp } from "./finance-app";
import { LandingPage } from "./landing-page";

function SplashScreen() {
  return (
    <main className="app-loading" dir="rtl">
      <BrandMark />
      <strong>دارایی‌بان</strong>
      <span>در حال آماده‌سازی فضای مالی...</span>
    </main>
  );
}

export default function Home() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [showAuth, setShowAuth] = useState(false);

  useEffect(() => {
    (window as Window & { __hydrated?: boolean }).__hydrated = true;
    document.getElementById("darayiban-boot-watchdog")?.remove();

    const shouldOpenAuth = () =>
      isNativeAndroidApp() || new URLSearchParams(window.location.search).get("auth") === "1";

    let active = true;
    const timeout = window.setTimeout(() => {
      if (!active) return;
      if (shouldOpenAuth()) setShowAuth(true);
      setLoading(false);
    }, 1500);

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        window.clearTimeout(timeout);
        setSession(data.session);
        if (!data.session && shouldOpenAuth()) setShowAuth(true);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        window.clearTimeout(timeout);
        if (shouldOpenAuth()) setShowAuth(true);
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
  if (session) return <FinanceApp key={session.user.id} session={session} />;
  if (showAuth) {
    return (
      <AuthScreen
        onBack={
          isNativeAndroidApp()
            ? undefined
            : () => {
                setShowAuth(false);
                window.scrollTo(0, 0);
              }
        }
      />
    );
  }
  return (
    <LandingPage
      onStart={() => {
        setShowAuth(true);
        window.scrollTo(0, 0);
      }}
    />
  );
}
