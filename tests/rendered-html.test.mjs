import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import test from "node:test";

const developmentPreviewMeta =
  /<meta(?=[^>]*\bname=["']codex-preview["'])(?=[^>]*\bcontent=["']development["'])[^>]*>/i;

test("defines production metadata and noscript fallback in Next.js layout", async () => {
  const layoutSource = await readFile(new URL("../app/layout.tsx", import.meta.url), "utf8");
  assert.match(layoutSource, /دارایی‌بان \| دستیار مالی شخصی/);
  assert.match(layoutSource, /<noscript>/);

  const builtHtmlPath = new URL("../.next/server/app/index.html", import.meta.url);
  if (existsSync(builtHtmlPath)) {
    const html = await readFile(builtHtmlPath, "utf8");
    assert.doesNotMatch(html, developmentPreviewMeta);
    assert.match(html, /<title>دارایی‌بان \| دستیار مالی شخصی<\/title>/);
  }
});

test("includes Google as an authentication option", async () => {
  const source = await readFile(new URL("../app/auth-screen.tsx", import.meta.url), "utf8");
  const siteUrlSource = await readFile(new URL("../lib/site-url.ts", import.meta.url), "utf8");
  assert.match(source, /ادامه با حساب گوگل/);
  assert.match(source, /provider:\s*"google"/);
  assert.match(source, /redirectTo:.*getAuthRedirectUrl\(\)/);
  assert.match(siteUrlSource, /https:\/\/selfmali\.vercel\.app/);
  assert.doesNotMatch(siteUrlSource, /darayiban\.su-bifyt-ub\.chatgpt\.site/);
});
