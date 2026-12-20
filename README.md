# دارایی‌بان (Darayiban)

<p align="center">
  <img src="./public/og.png" alt="دارایی‌بان؛ دستیار مالی شخصی فارسی با هوش مصنوعی و همگام‌سازی بانکی" width="100%" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=111827" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white" alt="TypeScript strict" />
  <img src="https://img.shields.io/badge/Supabase-PostgreSQL%20%2B%20RLS-3FCF8E?logo=supabase&logoColor=white" alt="Supabase PostgreSQL" />
  <img src="https://img.shields.io/badge/AI-Google%20Gemini-8E75B2" alt="AI financial assistant powered by Google Gemini" />
  <img src="https://img.shields.io/badge/Saman%20Bank-Mobillet%20Read--Only-0F766E" alt="Saman Bank Mobillet Read-Only" />
  <img src="https://img.shields.io/badge/MCP-Read--Only%20Server-1E293B" alt="Read-Only MCP Server" />
  <img src="https://img.shields.io/badge/Android-Capacitor%208.5%20%2B%20Kotlin-3DDC84?logo=android&logoColor=white" alt="Android app with Capacitor and Kotlin" />
  <img src="https://img.shields.io/badge/PWA-iOS%20%26%20Desktop-5A0FC8?logo=pwa&logoColor=white" alt="PWA for iOS and desktop" />
  <img src="https://img.shields.io/badge/UI-فارسی%20%7C%20RTL-6366F1" alt="Persian RTL interface" />
</p>

<p align="center">
  <a href="https://selfmali.vercel.app"><strong>نسخه زنده</strong></a> ·
  <a href="#اتصال-فقطخواندنی-بانک-سامان-موبایلت">اتصال بانک سامان</a> ·
  <a href="#دستیار-هوش-مصنوعی-مالی">دستیار هوش مصنوعی</a> ·
  <a href="#معماری-سیستم">معماری</a> ·
  <a href="#ساختار-پروژه">ساختار پروژه</a> ·
  <a href="#راه‌اندازی-محلی">راه‌اندازی محلی</a> ·
  <a href="./SECURITY.md">امنیت</a>
</p>

**دارایی‌بان** یک پلتفرم مدیریت مالی شخصی فارسی و چندکاربره (PWA + Android) است که مدیریت تراکنش‌ها، موجودی حساب‌ها، بودجه‌بندی، بدهی/طلب و دارایی‌ها را با **اتصال فقط‌خواندنی به موبایلت بانک سامان**، **ثبت خودکار پیامک بانکی iOS و Android**، **زیباسازی و یادگیری هوشمند نام فروشگاه‌ها** و **دستیار هوش مصنوعی Google Gemini** یکپارچه می‌کند.

> رابط کاربری کاملاً راست‌چین (RTL) با تم تیره و روشن طراحی شده، مبالغ را در دیتابیس به‌صورت ریال نگهداری و در UI به تومان نمایش می‌دهد و بر پایه تقویم شمسی (`Asia/Tehran`) کار می‌کند.

---

## قابلیت‌های کلیدی

### 1. اتصال فقط‌خواندنی بانک سامان (Saman Mobillet)
- **فقط‌خواندنی با لیست سفید اکید:** ارتباط با `mobillet.sb24.com` پس از تبادل کلید `ECDH (secp384r1)` و رمزنگاری `RSA-PKCS1` انجام می‌شود و در لایه `lib/mobillet.ts` فقط مسیرهای خواندنی مجاز هستند؛ هیچ مسیر انتقال وجه، پرداخت قبض یا تغییر رمز در سیستم وجود ندارد.
- **موجودی زنده و همگام‌سازی تراکنش‌ها:** دریافت موجودی لحظه‌ای سپرده‌ها و واکشی صفحه‌بندی‌شده تراکنش‌ها از پنل وب (با پشتیبانی از پل ایرانی برای میزبانی خارج از کشور) یا از طریق ابزار خط فرمان محلی (`npm run bridge:mobillet`).
- **زیباسازی شرح تراکنش و یادگیری خودکار پذیرنده:** تبدیل متن‌های خام و شلوغ بانکی به عنوان‌های تمیز و خوانا، به‌همراه یادگیری خودکار نام فروشگاه/پذیرنده از روی شناسه پایانه شاپرک و شماره کارت مبدا یا مقصد.
- **تطبیق هوشمند و حذف تراکنش‌های تکراری (Reconciliation):** جلوگیری از ثبت تکراری بین پیامک بانکی و خروجی موبایلت بر اساس کاربر، بانک (`سامان`)، جهت تراکنش، مبلغ دقیق و بازه زمانی ±۲۰ دقیقه؛ موارد مبهم بدون ادغام مخرب برای بررسی دستی ثبت می‌شوند.

### 2. دستیار هوش مصنوعی مالی (Google Gemini)
- **دسترسی ایزوله به داده کاربر:** متصل به تراکنش‌ها، موجودی بانک‌ها، بودجه‌ها، دارایی‌ها، بدهی‌ها و طلب‌های همان کاربر، با محاسبه تجمیع‌ها مستقیماً در دیتابیس.
- **اقدامات قابل بازگردانی:** برچسب‌گذاری گروهی، ویرایش تراکنش، ساخت بودجه مبتنی بر تگ و تعریف هشدار عبور از سقف هزینه با قابلیت Undo/بازگردانی تغییرات.
- **امنیت کلید مدل:** ارتباط از طریق Supabase Edge Function (`financial-assistant`) انجام می‌شود و کلید Gemini در Supabase Vault نگهداری می‌شود؛ هیچ کلیدی به مرورگر یا APK فرستاده نمی‌شود.

### 3. ثبت خودکار پیامک بانکی (Android & iOS)
- **اپ بومی Android (Capacitor 8.5 + Kotlin):** فعال‌سازی یک‌مرحله‌ای بدون MacroDroid با `BroadcastReceiver`، فیلتر کردن رمز پویا/OTP، صف آفلاین `WorkManager` با backoff نمایی و رمزنگاری توکن در `Android Keystore`.
- **اتوماسیون iPhone Shortcuts:** ارسال مستقیم متن پیامک بانکی به Edge Function `ingest-sms` با توکن اختصاصی هش‌شده و به‌روزرسانی خودکار آخرین موجودی حساب از روی «مانده» پیامک.

### 4. داشبورد مالی، تقویم شمسی و PWA
- صفحه معرفی (Landing Page) اختصاصی و احراز هویت ایمیل/رمز + Google OAuth.
- ثبت دستی تراکنش، ویرایش، دسته‌بندی با برچسب، سطل زباله با امکان بازیابی و حذف دائمی.
- بودجه‌بندی مبتنی بر برچسب (Tag-based Budgeting)، تقویم مالی شمسی و مدیریت بدهی/طلب/دارایی.
- اعلان‌های Web Push برای هشدار سقف هزینه روزانه و گزارش خلاصه روزانه زمان‌بندی‌شده با Supabase Cron.
- ابزار لوکال **MCP Server فقط‌خواندنی و ماسک‌شده** (`tools/mobillet-mcp`) برای اتصال ایمن دستیارهای هوشمند به داده‌های بانکی محلی.

---

## معماری سیستم

```mermaid
flowchart TD
  WEB["Web / PWA & Landing (Next.js 16 on Vercel)"] --> AUTH["Supabase Auth"]
  WEB --> DB[("Supabase PostgreSQL + RLS")]
  WEB --> ASST["Edge Function: financial-assistant"]
  ASST --> GEMINI["Google Gemini"]
  ASST --> DB

  MOB["Saman Mobillet API (ECDH + RSA Read-Only)"] --> BRIDGE["Local CLI Bridge / Iranian Gateway"]
  BRIDGE --> BANKSYNC["Edge Function: ingest-bank-sync"]
  BANKSYNC --> RECON["Deduplication & Merchant Learning"]
  RECON --> DB

  IOS["iOS Shortcuts"] --> SMS["Edge Function: ingest-sms"]
  AND["Android App (Kotlin + WorkManager)"] --> SMS
  SMS --> DB
  SMS --> PUSH["Web Push (VAPID)"]

  CRON["Supabase Cron"] --> ALERTS["spending-alerts & daily-summary"]
  ALERTS --> DB
  ALERTS --> PUSH

  STATE[("Encrypted Local State (AES-256-GCM)")] --> BRIDGE
  STATE --> MCP["Local Read-Only MCP Server (Masked)"]
```

---

## دستیار هوش مصنوعی مالی

| نمونه درخواست | قابلیت دستیار |
|---|---|
| «هزینه‌های این ماه من بیشتر مربوط به کدام دسته است؟» | تحلیل تراکنش‌های ثبت‌شده و گزارش توزیع هزینه‌ها |
| «به تراکنش‌های تاکسی برچسب رفت‌وآمد اضافه کن» | برچسب‌گذاری گروهی با حفظ تگ‌های قبلی و ثبت تاریخچه بازگردانی |
| «برای رفت‌وآمد این ماه یک بودجه دو میلیون تومانی بساز» | ساخت بودجه ماهانه مرتبط با برچسب مشخص |
| «اگر هزینه امروز از یک میلیون تومان بیشتر شد، خبرم کن» | ثبت هشدار هزینه و پایش خودکار با اعلان Web Push |

جزئیات کامل مدل، ابزارها و تست‌ها در [راهنمای دستیار مالی](docs/FINANCIAL_ASSISTANT.md) آمده است.

---

## اتصال فقط‌خواندنی بانک سامان (موبایلت)

طراحی یکپارچه‌سازی بانکی برای جلوگیری از ریسک انتقال وجه و رعایت محدودیت آی‌پی ایران، به‌صورت هیبریدی و فقط‌خواندنی پیاده‌سازی شده است:

- **قفل سخت مسیرها:** `lib/mobillet.ts` فقط مسیرهای `GET` (`config`, `account/deposits`, `transactions`) و `POST` احراز هویت خواندنی (`user/login`, `verification/generate-code`, `user/verify-mobile`) را می‌پذیرد.
- **نشست امن:** در مسیر وب (`MOBILLET_WEB_ENABLED`) نشست داخل کوکی رمزنگاری‌شده با `MOBILLET_COOKIE_SECRET` (حداقل ۳۲ کاراکتر، `httpOnly`, `sameSite=strict`) و محدودیت نرخ درخواست نگهداری می‌شود و دسترسی کاربر با توکن Supabase احراز می‌شود. در CLI محلی نیز وضعیت با `AES-256-GCM` خارج از مخزن نگهداری می‌شود.
- **تطبیق بدون تکرار:** راهنمای فنی تطبیق پیامک و موبایلت در [مستند Bank Sync](docs/BANK_SYNC.md) و گزارش ساختار API در [مستند Mobillet Schema](docs/MOBILLET_API_SCHEMA.md) مستند شده است.
- **سرور MCP محلی:** پیاده‌سازی مستقل در `tools/mobillet-mcp/` با خروجی ماسک‌شده (نمایش فقط ۴ رقم پایانی کارت/حساب/شبا و حذف کاراکترهای کنترلی).

---

## ساختار پروژه

```text
app/                         صفحات Next.js، داشبورد، صفحه فرود، احراز هویت و /api/mobillet
lib/                         کلاینت Supabase، هسته فقط‌خواندنی موبایلت، زیباساز/مرتب‌سازی و تطبیق بانکی
android/                     پروژه بومی Android (Capacitor + Kotlin + WorkManager + Keystore)
public/                      manifest، service worker، آیکن‌ها، دارایی‌های استاتیک و دانلود APK
scripts/                     اسکریپت‌های ساخت Android export، دریافت APK انتشار، تست Gemini و capture امن
supabase/
  functions/
    _shared/                 احراز توکن اتوماسیون، Web Push و منطق تطبیق (Reconciliation)
    ingest-sms/              تحلیل پیامک بانکی و ثبت تراکنش/موجودی
    ingest-bank-sync/        دریافت دسته‌ای همگام‌سازی موبایلت و تطبیق با پیامک‌ها
    financial-assistant/     دستیار گفتگو با Gemini و ابزارهای مالی با Undo
    assistant-spending-alerts/ بررسی زمان‌بندی‌شده هشدار سقف هزینه
    send-daily-summary/      ارسال گزارش خلاصه روزانه
  migrations/                تاریخچه اسکیمای Postgres، ایندکس‌های یکتا و سیاست‌های RLS
tools/
  mobillet-bridge/           CLI همگام‌سازی محلی بانک سامان از سیستم کاربر
  mobillet-mcp/              سرور MCP فقط‌خواندنی و ماسک‌شده (پکیج مجزا)
tests/                       تست‌های پیامک، دستیار (PGlite)، موبایلت، sanitize و reconciliation
docs/                        مستندات معماری، دستیار مالی، Bank Sync و راهنمای Android
.github/workflows/           CI (lint, typecheck, tests, build) و بیلد خودکار APK اندروید
```

---

## راه‌اندازی محلی

پیش‌نیازها:
- **Node.js 22.18** یا جدیدتر
- یک پروژه **Supabase** همراه با migrationها و Edge Functionهای این مخزن

```bash
git clone https://github.com/arschia/darayiban.git
cd darayiban
npm ci
cp .env.example .env.local
npm run dev
```

مقادیر متغیرهای محیطی در `.env.local`:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_YOUR_KEY
NEXT_PUBLIC_SITE_URL=http://localhost:3000

# تنظیمات اختیاری اتصال فقط‌خواندنی موبایلت سامان (در production پیش‌فرض خاموش مگر MOBILLET_WEB_ENABLED=1)
MOBILLET_WEB_ENABLED=1
MOBILLET_BASE_URL=https://mobillet.sb24.com/
MOBILLET_BRIDGE_SECRET=optional-shared-secret-for-https-gateway
MOBILLET_COOKIE_SECRET=replace-with-a-random-32-byte-secret
```

> کلید `service_role` فقط در محیط امن Supabase Edge Functions استفاده می‌شود و هرگز نباید در کد سمت کلاینت، مخزن Git یا متغیرهای `NEXT_PUBLIC_*` قرار گیرد.

---

## فرمان‌های کاربردی

| فرمان | کاربرد |
|---|---|
| `npm run dev` | اجرای محیط توسعه محلی Next.js |
| `npm run build` / `npm run build:vercel` | ساخت نسخه production با Webpack |
| `npm run start` | اجرای نسخه buildشده |
| `npm run lint` | بررسی قواعد ESLint |
| `npm run typecheck` | بررسی کامل تایپ‌ها با `tsc --noEmit` |
| `npm test` | اجرای کل تست‌ها (`test:sms`، `test:assistant` و `test:mobillet`) |
| `npm run build:android:web` | ساخت خروجی استاتیک Capacitor بدون مسیرهای سروری |
| `npm run android:sync` | ساخت رابط وب و همگام‌سازی پروژه Android |
| `npm run android:open` | باز کردن پروژه در Android Studio |
| `npm run bridge:mobillet` | اجرای CLI محلی همگام‌سازی موبایلت سامان |

---

## اتصال پیامک آیفون و اپ اندروید

### اتصال iPhone Shortcuts
در اپ از بخش «آموزش / اتصال خودکار» یک توکن اختصاصی بسازید و در Automation آیفون هنگام دریافت پیام، درخواست زیر را به Edge Function ارسال کنید:

```text
POST https://YOUR_PROJECT.supabase.co/functions/v1/ingest-sms
Header: x-selfmali-token: <YOUR_AUTOMATION_TOKEN>
```

```json
{
  "message": "متن کامل پیامک",
  "device_time": "زمان دریافت پیام روی آیفون",
  "bank_name": "نام بانک (اختیاری)"
}
```

### اپ بومی Android
نسخه اندروید با Capacitor و ماژول اختصاصی Kotlin ساخته شده و پس از یک‌بار ورود و اعطای دسترسی پیامک، تراکنش‌های ورودی را حتی در حالت آفلاین در صف `WorkManager` نگه می‌دارد و به سرور می‌فرستد. جزئیات نصب و بیلد در [راهنمای نسخه ۱.۱.۱](docs/ANDROID_1.1.1.md) و تنظیمات بیلد محلی با JDK 21 و SDK 36 در همان سند موجود است.

---

## احراز هویت و استقرار روی Vercel

برای تنظیم **Supabase Auth → URL Configuration**:
- **Site URL:** دامنه اصلی (`https://selfmali.vercel.app`)
- **Redirect URLs:**
  - `https://selfmali.vercel.app/**`
  - `https://*-YOUR-VERCEL-SLUG.vercel.app/**` (برای previewها)
  - `http://localhost:3000/**`
  - `app.darayiban.mobile://**` (برای اپ Android)

در Google OAuth فقط callback استاندارد Supabase ثبت می‌شود:

```text
https://YOUR_PROJECT.supabase.co/auth/v1/callback
```

شاخه `main` به‌صورت مستقیم برای استقرار روی Vercel تنظیم شده است و بررسی کیفیت کد، تایپ، تست‌ها و بیلد در `.github/workflows/ci.yml` به‌صورت خودکار انجام می‌شود.

---

## امنیت

- تمام جدول‌های مالی در PostgreSQL دارای **Row Level Security (RLS)** مبتنی بر شناسه کاربر هستند.
- هیچ اعتبارنامه بانکی در دیتابیس یا مرورگر ذخیره نمی‌شود و لایه موبایلت فاقد هرگونه دستور انتقال وجه است.
- خروجی‌های لاگ و MCP با کمک‌تابع‌های `redactSecrets` و masking پاک‌سازی می‌شوند تا شماره کارت ۱۶ رقمی، شماره شبا (`IR` + ۲۴ رقم) یا توکن‌ها نشت نکنند.
- فایل‌های `.env*`، پوشه `.mobillet-capture/` و فایل وضعیت رمزنگاری‌شده از Git مستثنا هستند.

برای گزارش آسیب‌پذیری و سیاست‌های امنیتی، [سند امنیت پروژه](SECURITY.md) را مطالعه کنید.

---

<p align="center">
  ساخته‌شده برای مدیریت مالی شخصی فارسی با تمرکز بر دقت، حریم خصوصی و اتوماسیون هوشمند بانکی.
</p>
