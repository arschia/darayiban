"use client";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="fa" dir="rtl">
      <body>
        <main className="app-loading" dir="rtl" style={{ padding: "2rem", textAlign: "center" }}>
          <strong>خطایی در اجرای دارایی‌بان رخ داد</strong>
          <p style={{ maxWidth: "460px", opacity: 0.85, fontSize: "0.9rem" }}>
            {error?.message || "اجرای برنامه در مرورگر با مشکل مواجه شد. Console مرورگر را بررسی کن یا کش سایت را پاک کن."}
          </p>
          <button
            className="primary-button small"
            onClick={() => reset()}
            style={{ marginTop: "0.75rem" }}
            type="button"
          >
            تلاش مجدد
          </button>
        </main>
      </body>
    </html>
  );
}
