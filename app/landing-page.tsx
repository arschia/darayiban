"use client";

import { useEffect, useRef } from "react";
import "./landing.css";
import { apk, download, versionName } from "../lib/android-release";
import { productionSiteUrl } from "../lib/site-url";

const LANDING_HTML = `
<a class="skip" href="#lp-main">رفتن به محتوای اصلی</a>
<header class="top"><div class="lp-progress"></div>
 <div class="wrap pair">
  <a href="#lp-top" class="brand"><span class="logo" aria-hidden="true"><i></i><i></i><i></i></span>دارایی‌بان</a>
  <nav aria-label="منوی اصلی" id="lp-nav"><a href="#features">ویژگی‌ها</a><a href="#steps">چطور کار می‌کنه؟</a><a href="#bank">اتصال بانکی</a><a href="#security">امنیت</a><a href="#install">نصب</a><a href="#faq">سؤالات متداول</a></nav>
  <div class="row"><a href="#install" data-link="start" class="btn primary">شروع کن <svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg></a><button class="toggle" type="button" aria-expanded="false" aria-controls="lp-nav" aria-label="منو"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="18" y2="18"/></svg></button></div>
 </div>
</header>
<main id="lp-main">
<section class="hero" id="lp-top">
 <div class="dots"></div><div class="aurora"></div>
 <svg class="ribbons" viewBox="0 0 1440 580" preserveAspectRatio="none" aria-hidden="true" fill="none"><defs><linearGradient id="lp-shimmer"><stop stop-color="#ad83ff"/><stop offset=".32" stop-color="#633cff" stop-opacity="0"/><stop offset=".67" stop-color="#4242ff" stop-opacity="0"/><stop offset="1" stop-color="#769bff"/></linearGradient></defs><path d="M-20 72 C230 120 150 510 590 405 S1100 545 1460 100" stroke="url(#lp-shimmer)" opacity="0.14" stroke-width="1"/><path d="M-20 78 C230 132 150 504 590 411 S1100 533 1460 112" stroke="url(#lp-shimmer)" opacity="0.14" stroke-width="1"/><path d="M-20 84 C230 144 150 498 590 417 S1100 521 1460 124" stroke="url(#lp-shimmer)" opacity="0.14" stroke-width="1"/><path d="M-20 90 C230 156 150 492 590 423 S1100 509 1460 136" stroke="url(#lp-shimmer)" opacity="0.14" stroke-width="1"/><path d="M-20 96 C230 168 150 486 590 429 S1100 497 1460 148" stroke="url(#lp-shimmer)" opacity="0.14" stroke-width="1"/><path d="M-20 102 C230 180 150 480 590 435 S1100 485 1460 160" stroke="url(#lp-shimmer)" opacity="0.14" stroke-width="1"/><path d="M-20 108 C230 192 150 474 590 441 S1100 473 1460 172" stroke="url(#lp-shimmer)" opacity="0.14" stroke-width="1"/><path d="M-20 114 C230 204 150 468 590 447 S1100 461 1460 184" stroke="url(#lp-shimmer)" opacity="0.64" stroke-width="2"/><path d="M-20 120 C230 216 150 462 590 453 S1100 449 1460 196" stroke="url(#lp-shimmer)" opacity="0.14" stroke-width="1"/><path d="M-20 126 C230 228 150 456 590 459 S1100 437 1460 208" stroke="url(#lp-shimmer)" opacity="0.14" stroke-width="1"/><path d="M-20 132 C230 240 150 450 590 465 S1100 425 1460 220" stroke="url(#lp-shimmer)" opacity="0.14" stroke-width="1"/><path d="M-20 138 C230 252 150 444 590 471 S1100 413 1460 232" stroke="url(#lp-shimmer)" opacity="0.14" stroke-width="1"/><path d="M-20 144 C230 264 150 438 590 477 S1100 401 1460 244" stroke="url(#lp-shimmer)" opacity="0.14" stroke-width="1"/><path d="M-20 150 C230 276 150 432 590 483 S1100 389 1460 256" stroke="url(#lp-shimmer)" opacity="0.14" stroke-width="1"/><path d="M-20 156 C230 288 150 426 590 489 S1100 377 1460 268" stroke="url(#lp-shimmer)" opacity="0.14" stroke-width="1"/><path d="M-20 162 C230 300 150 420 590 495 S1100 365 1460 280" stroke="url(#lp-shimmer)" opacity="0.14" stroke-width="1"/><path d="M-20 168 C230 312 150 414 590 501 S1100 353 1460 292" stroke="url(#lp-shimmer)" opacity="0.14" stroke-width="1"/></svg>
 <div class="wrap">
  <div class="flag"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/></svg> دستیار مالی فارسی</div>
  <h1><span>پول‌هایت</span> <span>را</span> <span class="gradient">واضح‌تر</span> <span class="gradient">ببین.</span></h1>
  <p>از پیامک بانکی تا گزارش روزانه، دارایی‌بان کمک می‌کنه ببینی پولت کجا می‌ره، چقدر از بودجه باقی مونده و چه دارایی‌هایی داری.</p>
  <div class="actions"><a class="btn primary" data-link="start" href="#install">شروع رایگان <svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg></a><a class="btn" data-link="demo" href="#assistant"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polygon points="10 8 16 12 10 16 10 8"/></svg> دیدن دمو</a></div>
 </div>
 <figure class="stage" aria-label="پیش‌نمایش داشبورد دارایی‌بان با مبلغ‌های پنهان">
  <div class="screen">
   <div class="rail" aria-hidden="true">
    <div class="brand"><span class="logo" aria-hidden="true"><i></i><i></i><i></i></span>دارایی‌بان</div>
    <span class="active"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg> خانه</span><span><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/></svg> دستیار مالی</span><span><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M14 8H8"/><path d="M16 12H8"/><path d="M13 16H8"/></svg> تراکنش‌ها</span><span><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/><path d="M8 14h.01"/><path d="M12 14h.01"/><path d="M16 14h.01"/><path d="M8 18h.01"/><path d="M12 18h.01"/><path d="M16 18h.01"/></svg> تقویم مالی</span><span><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M11 15h2a2 2 0 1 0 0-4h-3c-.6 0-1.1.2-1.4.6L3 17"/><path d="m7 21 1.6-1.4c.3-.4.8-.6 1.4-.6h4c1.1 0 2.1-.4 2.8-1.2l4.6-4.4a2 2 0 0 0-2.75-2.91l-4.2 3.9"/><path d="m2 16 6 6"/><circle cx="16" cy="9" r="2.9"/><circle cx="6" cy="5" r="3"/></svg> بدهی و طلب</span><span><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="6"/><path d="M18.09 10.37A6 6 0 1 1 10.34 18"/><path d="M7 6h1v4"/><path d="m16.71 13.88.7.71-2.82 2.82"/></svg> دارایی‌ها</span><span><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg> بودجه‌بندی</span><span><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/></svg> اعلان‌ها</span>
   </div>
   <div class="dash">
    <div class="dashhead pair"><strong>نمای کلی</strong><div class="row"><span>پیش‌نمایش داشبورد</span><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/></svg> <svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/></svg></div></div>
    <div class="metrics">
     <div class="metric" style="--c:var(--indigo)"><strong><span class="symbol"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M17 14h.01"/><path d="M7 7h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14"/></svg></span>ارزش دارایی</strong><div><span><b>••••</b> تومان</span><svg class="sparkline" viewBox="0 0 100 36" preserveAspectRatio="none" aria-hidden="true"><path d="M0 32Q14 30 19 20T38 18T63 13T86 9L100 2" stroke="currentColor" stroke-width="2.8" fill="none" stroke-linecap="round"/></svg></div></div>
     <div class="metric" style="--c:var(--green)"><strong><span class="symbol"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M17 7 7 17"/><path d="M17 17H7V7"/></svg></span>درآمد ماه</strong><div><span><b>••••</b> تومان</span><svg class="sparkline" viewBox="0 0 100 36" preserveAspectRatio="none" aria-hidden="true"><path d="M0 30Q12 17 27 24T51 17T78 12L100 3" stroke="currentColor" stroke-width="2.8" fill="none" stroke-linecap="round"/></svg></div></div>
     <div class="metric" style="--c:var(--red)"><strong><span class="symbol"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M7 7h10v10"/><path d="M7 17 17 7"/></svg></span>هزینه ماه</strong><div><span><b>••••</b> تومان</span><svg class="sparkline" viewBox="0 0 100 36" preserveAspectRatio="none" aria-hidden="true"><path d="M0 6Q11 16 25 11T48 19T72 20T100 25" stroke="currentColor" stroke-width="2.8" fill="none" stroke-linecap="round"/></svg></div></div>
    </div>
    <div class="charts">
     <div class="chart">
      <div class="pair"><strong>جریان درآمد و هزینه</strong><div class="legend"><span><i class="dot" style="--c:var(--green)"></i> درآمد</span><span><i class="dot" style="--c:var(--red)"></i> هزینه</span></div></div>
      <svg viewBox="0 0 500 146" class="graph" aria-hidden="true" preserveAspectRatio="none">
       <defs>
        <linearGradient id="lp-plus" x2="0" y2="1"><stop stop-color="#53ffd0" stop-opacity=".36"/><stop offset="1" stop-color="#51ffcb" stop-opacity="0"/></linearGradient>
        <linearGradient id="lp-minus" x2="0" y2="1"><stop stop-color="#ff7488" stop-opacity=".34"/><stop offset="1" stop-color="#ff7488" stop-opacity=".02"/></linearGradient>
       </defs>
       <path d="M0 6H500M0 40H500M0 75H500M0 110H500M0 145H500" fill="none" stroke="#ffffff21" stroke-dasharray="4 5"/>
       <path d="M408 10V146" stroke="#ffffff84" stroke-dasharray="5 4"/><path d="M0 96C58 96 50 56 103 66S168 96 219 55S292 72 338 50S370 13 408 23S472 50 500 22 V146H0Z" fill="url(#lp-plus)"/><path d="M0 96C58 96 50 56 103 66S168 96 219 55S292 72 338 50S370 13 408 23S472 50 500 22" fill="none" stroke="#59edbd" stroke-width="3.4" stroke-linecap="round"/><circle cx="408" cy="23" r="6" stroke="white" fill="#59edbd" stroke-width="1.5"/><path d="M0 124C56 122 66 93 114 107S185 116 213 100S260 77 310 96S372 83 408 82S463 93 500 70 V146H0Z" fill="url(#lp-minus)"/><path d="M0 124C56 122 66 93 114 107S185 116 213 100S260 77 310 96S372 83 408 82S463 93 500 70" fill="none" stroke="#ff858c" stroke-width="3.4" stroke-linecap="round"/><circle cx="408" cy="82" r="6" stroke="white" fill="#ff858c" stroke-width="1.5"/>
      </svg>
      <div class="months"><span>تیر</span><span>مرداد</span><span>شهریور</span><span>مهر</span><span>آبان</span><span>آذر</span></div>
     </div>
     <div class="assets"><strong>ترکیب دارایی</strong><div class="ring"><div><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/></svg></div></div>
     <div class="legend"><span><i class="dot" style="--c:#576aff"></i> سپرده</span><span><i class="dot" style="--c:#ab7af8"></i> طلا</span><span><i class="dot" style="--c:#49d2ff"></i> ارز</span><span><i class="dot" style="--c:#50edbd"></i> بیت‌کوین</span></div></div>
    </div>
   </div>
  </div>
  <div class="floatcard ai"><span class="symbol"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/></svg></span><div>دستیار مالی<small>گزارش امروزت آماده‌ست</small></div></div>
  <div class="floatcard sms"><span class="symbol"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 7 17l-5-5"/><path d="m22 10-7.5 7.5L13 16"/></svg></span><div>واریز ثبت شد<small>از پیامک بانکی</small></div></div>
 </figure>
</section>
<div class="wrap trust">
 <div class="row"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/></svg> اطلاعات هر حساب جداست</div>
 <div class="row"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/></svg> ثبت خودکار تراکنش</div>
 <div class="row"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m5 8 6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/></svg> کاملاً فارسی</div>
 <div class="row"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/></svg> نصب مثل اپ واقعی</div>
</div>
<section id="features" class="wrap block">
 <div class="head reveal"><div class="eyebrow"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/></svg> ویژگی‌های دارایی‌بان</div><h2>از خرج روزانه تا <span class="gradient">کل دارایی‌هات</span></h2></div>
 <div class="grid bento">
  <article class="card reveal" style="--c:var(--purple)"><span class="symbol"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/></svg></span><h3>دستیار هوشمند فارسی</h3><p>مثل گفت‌وگو با یک دوست، درباره‌ی خرج‌هات بپرس و با کمک هوش مصنوعی تراکنش‌هات رو دسته‌بندی کن.</p>
   <div class="microchat"><span class="ask">خریدهای سوپرمارکت رو کجا بذارم؟</span><span class="reply">توی دسته‌ی «خوراک» بذارشون.</span></div>
  </article>
  <article class="card reveal" style="--c:var(--green)"><span class="symbol"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M13 8H7"/><path d="M17 12H7"/></svg></span><h3>ثبت خودکار تراکنش</h3><p>بعد از راه‌اندازی، واریز و برداشت از روی پیامک بانک ثبت می‌شن. لازم نیست مبلغ رو دوباره تایپ کنی.</p>
   <div class="mini"><div class="minirow"><span><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg> پیامک بانک</span><span class="negative">برداشت</span></div><div class="minirow"><span><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M14 8H8"/><path d="M16 12H8"/><path d="M13 16H8"/></svg> تراکنش</span><span class="positive"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg> ثبت شد</span></div></div>
  </article>
  <article class="card reveal" style="--c:var(--cyan)"><span class="symbol"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg></span><h3>بودجه‌بندی</h3><p>برای هر دسته سقف بذار و ببین چقدر از بودجه باقی مونده.</p>
   <div class="mini"><span>خوراک</span><div class="bar"></div><span>رفت‌وآمد</span><div class="bar" style="--fill:40%;--c:var(--purple)"></div></div>
  </article>
  <article class="card reveal" style="--c:#ffd080"><span class="symbol"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="6"/><path d="M18.09 10.37A6 6 0 1 1 10.34 18"/><path d="M7 6h1v4"/><path d="m16.71 13.88.7.71-2.82 2.82"/></svg></span><h3>سبد دارایی‌ها</h3><p>ارزش طلا، ارز، بیت‌کوین و سپرده‌هات رو یک‌جا ببین.</p>
   <div class="mini"><div class="minirow"><span><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12l4 6-10 13L2 9Z"/><path d="M11 3 8 9l4 13 4-13-3-6"/><path d="M2 9h20"/></svg> طلا</span><span><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M11.767 19.089c4.924.868 6.14-6.025 1.216-6.894m-1.216 6.894L5.86 18.047m5.908 1.042-.347 1.97m1.563-8.864c4.924.869 6.14-6.025 1.215-6.893m-1.215 6.893-3.94-.694m5.155-6.2L8.29 4.26m5.908 1.042.348-1.97M7.48 20.364l3.126-17.727"/></svg> بیت‌کوین</span></div><div class="minirow"><span><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><line x1="12" x2="12" y1="2" y2="22"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg> ارز</span><span><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><line x1="3" x2="21" y1="22" y2="22"/><line x1="6" x2="6" y1="18" y2="11"/><line x1="10" x2="10" y1="18" y2="11"/><line x1="14" x2="14" y1="18" y2="11"/><line x1="18" x2="18" y1="18" y2="11"/><polygon points="12 2 20 7 4 7"/></svg> سپرده</span></div></div>
  </article>
  <article class="card reveal" style="--c:var(--red)"><span class="symbol"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M11 15h2a2 2 0 1 0 0-4h-3c-.6 0-1.1.2-1.4.6L3 17"/><path d="m7 21 1.6-1.4c.3-.4.8-.6 1.4-.6h4c1.1 0 2.1-.4 2.8-1.2l4.6-4.4a2 2 0 0 0-2.75-2.91l-4.2 3.9"/><path d="m2 16 6 6"/><circle cx="16" cy="9" r="2.9"/><circle cx="6" cy="5" r="3"/></svg></span><h3>بدهی و طلب</h3><p>هر مبلغ رو با نام شخص و تاریخ سررسید ثبت کن تا بدونی کی باید پرداخت کنی و از کی طلب داری.</p>
   <div class="mini"><div class="minirow"><span class="negative"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M7 7h10v10"/><path d="M7 17 17 7"/></svg> بدهی</span>نزدیک سررسید</div><div class="minirow"><span class="positive"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M17 7 7 17"/><path d="M17 17H7V7"/></svg> طلب</span>در انتظار تسویه</div></div>
  </article>
  <article class="card reveal" style="--c:var(--indigo)"><span class="symbol"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/><path d="M8 14h.01"/><path d="M12 14h.01"/><path d="M16 14h.01"/><path d="M8 18h.01"/><path d="M12 18h.01"/><path d="M16 18h.01"/></svg></span><h3>تقویم مالی شمسی</h3><p>هر روز رو روی تقویم انتخاب کن تا واریزها، برداشت‌ها و تراکنش‌های همون روز رو ببینی.</p>
   <div class="mini"><div class="minirow"><span>گزارش روز</span><span class="positive">واریز</span><span class="negative">برداشت</span></div>
   <div class="week" aria-hidden="true"><span>ش<i class="dot" style="--c:var(--green)"></i></span><span>ی<i class="dot" style="--c:transparent"></i></span><span>د<i class="dot" style="--c:var(--red)"></i></span><span class="here">س<i class="dot" style="--c:var(--green)"></i></span><span>چ<i class="dot" style="--c:transparent"></i></span><span>پ<i class="dot" style="--c:var(--red)"></i></span><span>ج<i class="dot" style="--c:transparent"></i></span></div></div>
  </article>
 </div>
</section>
<section id="steps" class="wrap block">
 <div class="head reveal"><div class="eyebrow">چطور کار می‌کنه؟</div><h2>از پیامک بانک تا گزارش مالی</h2></div>
 <div class="pipeline reveal" aria-label="نمایش فرایند ثبت خودکار">
  <div class="node"><i><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg></i><div><small>پیامک بانکی</small><b>خرید از فروشگاه</b></div></div>
  <div class="wire"></div>
  <div class="node"><i><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 7 17l-5-5"/><path d="m22 10-7.5 7.5L13 16"/></svg></i><div><small>تراکنش ثبت شد</small><b>خوراک</b></div></div>
  <div class="wire"></div>
  <div class="node"><div><small>بودجه‌ی خوراک</small><div class="bar"></div></div><div class="bars"><i style="--height:22%;--d:0ms"></i><i style="--height:40%;--d:60ms"></i><i style="--height:30%;--d:120ms"></i><i style="--height:64%;--d:180ms"></i><i style="--height:45%;--d:240ms"></i><i style="--height:80%;--d:300ms"></i><i style="--height:99%;--d:360ms"></i></div></div>
 </div>
 <ol class="steps reveal">
  <li><b>۰۱</b><h3>حساب بساز</h3><p>وارد دارایی‌بان شو و حساب مالی شخصی‌ات رو بساز.</p></li>
  <li><b>۰۲</b><h3>پیامک بانک رو وصل کن</h3><p>در آیفون از میان‌برها و در اندروید از اتوماسیون استفاده کن.</p></li>
  <li><b>۰۳</b><h3>ثبت رو به دارایی‌بان بسپار</h3><p>با رسیدن پیامک بانکی، تراکنش به فهرستت اضافه می‌شه.</p></li>
  <li><b>۰۴</b><h3>گزارش و هشدار بگیر</h3><p>ساعت گزارش روزانه و سقف هزینه رو خودت تنظیم کن.</p></li>
 </ol>
</section>
<section class="block wrap" id="bank">
 <div class="head reveal"><div class="eyebrow"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" x2="21" y1="22" y2="22"/><line x1="6" x2="6" y1="18" y2="11"/><line x1="10" x2="10" y1="18" y2="11"/><line x1="14" x2="14" y1="18" y2="11"/><line x1="18" x2="18" y1="18" y2="11"/><polygon points="12 2 20 7 4 7"/></svg> اتصال به همراه بانک</div>
 <h2>مستقیم به <span class="gradient">همراه بانکت</span> وصل شو</h2>
 <p>موجودی زنده و گردش حساب‌ات رو توی دارایی‌بان ببین، بدون ثبت دستی.</p></div>
 <div class="connect reveal">
  <div class="bridge">
   <div class="phone"><div class="island"></div><div class="symbol"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" x2="21" y1="22" y2="22"/><line x1="6" x2="6" y1="18" y2="11"/><line x1="10" x2="10" y1="18" y2="11"/><line x1="14" x2="14" y1="18" y2="11"/><line x1="18" x2="18" y1="18" y2="11"/><polygon points="12 2 20 7 4 7"/></svg></div><strong>همراه بانک</strong>
   <div class="ledger"><span>گردش حساب</span><div class="positive"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 7 7 17"/><path d="M17 17H7V7"/></svg> واریز</div><div class="negative"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 7h10v10"/><path d="M7 17 17 7"/></svg> برداشت</div></div></div>
   <div class="wire"><div class="seal"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/></svg></div></div>
   <div class="livecard"><div class="pair"><div class="brand"><span class="logo" aria-hidden="true"><i></i><i></i><i></i></span>دارایی‌بان</div><i></i></div>
   <p>موجودی زنده</p>
   <div class="amount"><bdi id="lp-amount" dir="ltr">••••••</bdi> تومان</div>
   <svg viewBox="0 0 300 60" aria-hidden="true"><path d="M0 49 Q29 14 60 31 T121 25 T181 22 T244 15 T300 5" stroke="currentColor" fill="none" stroke-width="3"/></svg>
   </div>
  </div>
  <form id="lp-tryBalance" class="try-balance"><label for="lp-trial">نمایش آزمایشی با مبلغ دلخواه</label><div><input id="lp-trial" inputmode="numeric" maxlength="15" placeholder="مبلغ نمونه به تومان" autocomplete="off" required><button type="submit">به‌روزرسانی <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg></button></div></form>
  <ul class="badges"><li><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></svg> فقط‌خواندنی</li><li><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="16" r="1"/><rect x="3" y="10" width="18" height="12" rx="2"/><path d="M7 10V7a5 5 0 0 1 10 0v3"/></svg> بدون امکان برداشت یا انتقال پول</li><li><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 15v-2a2 2 0 1 0-4 0v2"/><path d="M9 17H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3.5"/><rect x="13" y="15" width="8" height="5" rx="1"/></svg> رمز عبور ذخیره نمی‌شه و با تأیید پیامک (OTP) خودت وصل می‌شی</li></ul>
 </div>
 <div class="pair banktitle"><h3>بانک‌های پشتیبانی‌شده</h3><button type="button" class="pause" aria-label="توقف حرکت فهرست" aria-pressed="false"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="14" y="4" width="4" height="16" rx="1"/><rect x="6" y="4" width="4" height="16" rx="1"/></svg><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="6 3 20 12 6 21 6 3"/></svg></button></div>
 <div class="marquee" tabindex="0" aria-label="وضعیت اتصال بانک‌ها"><div class="belt"><ul><li><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" x2="21" y1="22" y2="22"/><line x1="6" x2="6" y1="18" y2="11"/><line x1="10" x2="10" y1="18" y2="11"/><line x1="14" x2="14" y1="18" y2="11"/><line x1="18" x2="18" y1="18" y2="11"/><polygon points="12 2 20 7 4 7"/></svg> موبایلت سامان <em class="live">فعال</em></li><li><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" x2="21" y1="22" y2="22"/><line x1="6" x2="6" y1="18" y2="11"/><line x1="10" x2="10" y1="18" y2="11"/><line x1="14" x2="14" y1="18" y2="11"/><line x1="18" x2="18" y1="18" y2="11"/><polygon points="12 2 20 7 4 7"/></svg> بام (بانک ملی) <em>به‌زودی</em></li><li><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" x2="21" y1="22" y2="22"/><line x1="6" x2="6" y1="18" y2="11"/><line x1="10" x2="10" y1="18" y2="11"/><line x1="14" x2="14" y1="18" y2="11"/><line x1="18" x2="18" y1="18" y2="11"/><polygon points="12 2 20 7 4 7"/></svg> همراه بانک ملت <em>به‌زودی</em></li><li><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" x2="21" y1="22" y2="22"/><line x1="6" x2="6" y1="18" y2="11"/><line x1="10" x2="10" y1="18" y2="11"/><line x1="14" x2="14" y1="18" y2="11"/><line x1="18" x2="18" y1="18" y2="11"/><polygon points="12 2 20 7 4 7"/></svg> همراه بانک تجارت <em>به‌زودی</em></li><li><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" x2="21" y1="22" y2="22"/><line x1="6" x2="6" y1="18" y2="11"/><line x1="10" x2="10" y1="18" y2="11"/><line x1="14" x2="14" y1="18" y2="11"/><line x1="18" x2="18" y1="18" y2="11"/><polygon points="12 2 20 7 4 7"/></svg> همراه بانک پاسارگاد <em>به‌زودی</em></li><li><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" x2="21" y1="22" y2="22"/><line x1="6" x2="6" y1="18" y2="11"/><line x1="10" x2="10" y1="18" y2="11"/><line x1="14" x2="14" y1="18" y2="11"/><line x1="18" x2="18" y1="18" y2="11"/><polygon points="12 2 20 7 4 7"/></svg> همراه بانک سپه <em>به‌زودی</em></li><li><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" x2="21" y1="22" y2="22"/><line x1="6" x2="6" y1="18" y2="11"/><line x1="10" x2="10" y1="18" y2="11"/><line x1="14" x2="14" y1="18" y2="11"/><line x1="18" x2="18" y1="18" y2="11"/><polygon points="12 2 20 7 4 7"/></svg> همراه بانک صادرات <em>به‌زودی</em></li><li><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" x2="21" y1="22" y2="22"/><line x1="6" x2="6" y1="18" y2="11"/><line x1="10" x2="10" y1="18" y2="11"/><line x1="14" x2="14" y1="18" y2="11"/><line x1="18" x2="18" y1="18" y2="11"/><polygon points="12 2 20 7 4 7"/></svg> همراه بانک رفاه <em>به‌زودی</em></li><li><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" x2="21" y1="22" y2="22"/><line x1="6" x2="6" y1="18" y2="11"/><line x1="10" x2="10" y1="18" y2="11"/><line x1="14" x2="14" y1="18" y2="11"/><line x1="18" x2="18" y1="18" y2="11"/><polygon points="12 2 20 7 4 7"/></svg> همراه بانک کشاورزی <em>به‌زودی</em></li></ul></div></div>
 <p class="suggest">بانک تو توی لیست نیست؟ <a href="#bank" data-link="suggest">بهمون بگو.</a></p>
</section>
<section id="assistant" class="wrap block">
 <div class="showcase reveal">
  <div>
   <div class="eyebrow"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/></svg> دستیار هوشمند</div>
   <h2>سؤالت رو <span class="gradient">فارسی بپرس.</span></h2>
   <p>یک سؤال نمونه انتخاب کن تا ببینی دستیار چطور برای بررسی تراکنش‌ها و پیگیری هزینه‌ها کمکت می‌کنه.</p>
   <div class="choices" role="group" aria-label="موضوع گفت‌وگوی نمونه">
    <button type="button" class="choice" aria-pressed="true">هزینه خوراک</button>
    <button type="button" class="choice" aria-pressed="false">دسته‌بندی</button>
    <button type="button" class="choice" aria-pressed="false">هشدار هزینه</button>
   </div>
  </div>
  <div class="chat">
   <div class="pair"><strong class="row"><span class="star"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/></svg></span> دارایی‌بان</strong><small>گفت‌وگوی نمونه</small></div>
   <div class="messages" aria-live="polite" aria-atomic="true">
    <div class="bubble ask" id="lp-question">این ماه کدوم خریدها رو توی دسته‌ی خوراک گذاشتم؟</div>
    <div class="bubble reply" id="lp-answer"><span class="star"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/></svg></span><span>خریدهای سوپرمارکت و نانوایی توی دسته‌ی خوراک هستن. می‌خوای فهرستشون رو ببینی؟</span></div>
   </div>
  </div>
 </div>
</section>
<section id="security" class="wrap block">
 <div class="head reveal"><div class="eyebrow"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/></svg> امنیت و حریم خصوصی</div><h2>اطلاعات مالی‌ات شخصی می‌مونه.</h2></div>
 <div class="grid safety">
  <article class="card reveal" style="--c:var(--green)"><span class="symbol"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="16" r="1"/><rect x="3" y="10" width="18" height="12" rx="2"/><path d="M7 10V7a5 5 0 0 1 10 0v3"/></svg></span><h3>حساب‌های جدا از هم</h3><p>تراکنش‌ها، دارایی‌ها و بودجه‌ی هر حساب کاملاً از اطلاعات حساب‌های دیگه جداست.</p></article>
  <article class="card reveal" style="--c:var(--indigo)"><span class="symbol"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><line x1="3" x2="21" y1="22" y2="22"/><line x1="6" x2="6" y1="18" y2="11"/><line x1="10" x2="10" y1="18" y2="11"/><line x1="14" x2="14" y1="18" y2="11"/><line x1="18" x2="18" y1="18" y2="11"/><polygon points="12 2 20 7 4 7"/></svg></span><h3>اتصال فقط‌خواندنی به موبایلت سامان</h3><p>موجودی زنده رو می‌بینی. این اتصال اجازه‌ی برداشت یا جابه‌جایی پول نمی‌ده.</p></article>
  <article class="card reveal" style="--c:var(--purple)"><span class="symbol"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M19 15v-2a2 2 0 1 0-4 0v2"/><path d="M9 17H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3.5"/><rect x="13" y="15" width="8" height="5" rx="1"/></svg></span><h3>انتقال امن پیامک</h3><p>وقتی ثبت خودکار رو فعال می‌کنی، پیامک بانکی برای ثبت تراکنش به‌صورت امن به دارایی‌بان می‌رسه.</p></article>
 </div>
</section>
<section id="install" class="wrap block">
 <div class="head reveal"><div class="eyebrow">نصب دارایی‌بان</div><h2>روی گوشی یا پشت میز کار</h2><p>نسخه‌ی وب رو در مرورگر باز کن یا مثل یک برنامه روی گوشی و دسکتاپ نصبش کن.</p></div>
 <div class="platforms">
  <article class="card reveal" style="--c:var(--green)"><span class="symbol"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/></svg></span><div><h3>اندروید</h3><p>نسخه‌ی اندروید رو نصب کن و برای ثبت خودکار تراکنش‌ها، اتوماسیون پیامک بانکی رو راه بنداز.</p>${download ? `<a class="btn primary" data-link="android" href="${productionSiteUrl}/downloads/${apk}" download="${apk}"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg> دانلود برای اندروید ${versionName}</a>` : "<p>نسخه جدید در حال آماده‌سازی است.</p>"}</div></article>
  <article class="card reveal" style="--c:var(--indigo)"><span class="symbol"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20.94c1.5 0 2.75 1.06 4 1.06 3 0 6-8 6-12.22A4.91 4.91 0 0 0 17 5c-2.22 0-4 1.44-5 2-1-.56-2.78-2-5-2a4.9 4.9 0 0 0-5 4.78C2 14 5 22 8 22c1.25 0 2.5-1.06 4-1.06Z"/><path d="M10 2c1 .5 2 2 2 5"/></svg></span><div><h3>آیفون و آیپد</h3><p>نسخه‌ی وب رو در سافاری باز کن. از منوی اشتراک‌گذاری، «افزودن به صفحه اصلی» رو انتخاب کن.</p><a class="btn" data-link="ios" href="#install"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" x2="12" y1="2" y2="15"/></svg> نصب روی آیفون</a></div></article>
 </div>
 <a class="desktop" data-link="web" href="#install"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/></svg> باز کردن نسخه‌ی وب <svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg></a>
</section>
<section class="wrap block faq" id="faq">
 <div class="reveal"><div class="eyebrow">سؤالات متداول</div><h2>قبل از شروع</h2></div>
 <div class="reveal">
  <details name="lp-faq" open><summary>برای ثبت تراکنش حتماً باید پیامک رو وصل کنم؟ <svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="M12 5v14"/></svg></summary><p>نه، می‌تونی تراکنش‌ها رو دستی ثبت کنی. اتصال پیامک برای وقتیه که می‌خوای واریز و برداشت خودکار ثبت بشه.</p></details>
  <details name="lp-faq"><summary>ثبت خودکار در آیفون چطور کار می‌کنه؟ <svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="M12 5v14"/></svg></summary><p>با برنامه‌ی میان‌برهای آیفون (Shortcuts) یک اتوماسیون برای پیامک بانکی تنظیم می‌کنی تا دارایی‌بان تراکنش رو از روی پیامک ثبت کنه.</p></details>
  <details name="lp-faq"><summary>اگه اشتباهی تراکنشی رو حذف کنم چی می‌شه؟ <svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="M12 5v14"/></svg></summary><p>سطل زباله رو باز کن، تراکنش رو پیدا کن و «بازیابی» رو بزن تا به فهرست تراکنش‌هات برگرده.</p></details>
  <details name="lp-faq"><summary>چطور بفهمم از سقف هزینه‌ی روزانه رد شدم؟ <svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="M12 5v14"/></svg></summary><p>در تنظیمات اعلان‌ها، سقف هزینه‌ی روزانه رو تعیین و هشدارش رو روشن کن. وقتی مجموع هزینه‌های روز از اون مبلغ بگذره، اعلان می‌گیری.</p></details>
  <details name="lp-faq"><summary>دستیار هوش مصنوعی چه کمکی می‌کنه؟ <svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="M12 5v14"/></svg></summary><p>می‌تونی فارسی چت کنی، درباره‌ی خرج‌هات بپرسی، تراکنش‌ها رو دسته‌بندی کنی یا برای هزینه‌ها هشدار بذاری.</p></details>
  <details name="lp-faq"><summary>روی کامپیوتر هم می‌تونم از دارایی‌بان استفاده کنم؟ <svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="M12 5v14"/></svg></summary><p>بله. می‌تونی نسخه‌ی وب رو باز کنی یا در مرورگری که از نصب وب‌اپ پشتیبانی می‌کنه، دارایی‌بان رو روی دسکتاپ نصب کنی.</p></details>
 </div>
</section>
<section class="wrap block">
 <div class="final reveal"><h2>اولین تراکنشت رو ثبت کن.</h2><p>از همین امروز ببین پولت کجا می‌ره و چقدر برات می‌مونه.</p><a class="btn" href="#install" data-link="start">شروع رایگان <svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg></a></div>
</section>
</main>
<footer class="wrap"><div class="pair"><a href="#lp-top" class="brand"><span class="logo" aria-hidden="true"><i></i><i></i><i></i></span>دارایی‌بان</a><div class="row"><a href="#features">ویژگی‌ها</a><a href="#security">حریم خصوصی</a><a href="#install">نصب</a><a href="#faq">سؤالات متداول</a></div><a href="#lp-top" class="row">بازگشت به بالا <svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 7-7 7 7"/><path d="M12 19V5"/></svg></a></div></footer>
<dialog id="lp-pending" aria-labelledby="lp-pendingTitle"><div class="pair"><h2 id="lp-pendingTitle">پیشنهاد بانک جدید</h2><button type="button" aria-label="بستن"><svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button></div><p></p><a class="btn primary" href="#lp-top" data-link="start">ورود به دارایی‌بان <svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg></a></dialog>
`;

export function LandingPage({ onStart }: { onStart: () => void }) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const $ = <T extends Element = HTMLElement>(sel: string) => root.querySelector<T>(sel);
    const all = <T extends Element = HTMLElement>(sel: string) => Array.from(root.querySelectorAll<T>(sel));
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const cleanups: Array<() => void> = [];

    const on = <K extends keyof HTMLElementEventMap>(
      el: EventTarget | null | undefined,
      ev: K | string,
      fn: EventListenerOrEventListenerObject,
      opts?: AddEventListenerOptions,
    ) => {
      if (!el) return;
      el.addEventListener(ev, fn, opts);
      cleanups.push(() => el.removeEventListener(ev, fn, opts));
    };

    const pop = $<HTMLDialogElement>("#lp-pending");
    const popTitle = $("#lp-pendingTitle");

    all<HTMLAnchorElement>("[data-link]").forEach((el) => {
      const id = el.dataset.link;
      if (id === "start" || id === "web" || id === "ios") {
        on(el, "click", (e) => {
          e.preventDefault();
          pop?.close();
          onStart();
        });
      } else if (id === "suggest") {
        on(el, "click", (e) => {
          e.preventDefault();
          if (popTitle) popTitle.textContent = "پیشنهاد بانک جدید";
          const p = pop?.querySelector("p");
          if (p) p.textContent = "فعلاً اتصال مستقیم برای موبایلت سامان فعاله و بانک‌های دیگه به‌زودی اضافه می‌شن. همچنین ثبت خودکار پیامک برای همه بانک‌های ایران هم‌اکنون در دسترسه.";
          pop?.showModal();
        });
      }
    });

    const closeBtn = pop?.querySelector("button");
    on(closeBtn, "click", () => pop?.close());
    on(pop, "click", (e) => {
      if (e.target === pop && !pop?.matches(":hover")) pop?.close();
    });

    const menu = $("#lp-nav");
    const toggle = $(".toggle");
    const setMenu = (open: boolean) => {
      menu?.classList.toggle("open", open);
      toggle?.setAttribute("aria-expanded", String(open));
    };
    on(toggle, "click", () => setMenu(!menu?.classList.contains("open")));
    on(document, "click", (e) => {
      if (toggle && !toggle.contains(e.target as Node)) setMenu(false);
    });
    on(document, "keydown", (e) => {
      const ke = e as KeyboardEvent;
      if (ke.key === "Escape" && menu?.classList.contains("open")) {
        setMenu(false);
        (toggle as HTMLElement | null)?.focus();
      }
    });

    const questionEl = $("#lp-question");
    const answerEl = $("#lp-answer");
    const topics: Array<[string, string]> = [
      [
        questionEl?.textContent ?? "این ماه کدوم خریدها رو توی دسته‌ی خوراک گذاشتم؟",
        answerEl?.querySelector("span:last-child")?.textContent ?? "خریدهای سوپرمارکت و نانوایی توی دسته‌ی خوراک هستن. می‌خوای فهرستشون رو ببینی؟",
      ],
      ["کرایه تاکسی رو کجا ثبت کنم؟", "دسته‌ی «حمل‌ونقل» مناسبه. می‌خوای این سفر رو به همون دسته اضافه کنم؟"],
      ["اگه از سقف هزینه روزانه رد شدم، خبرم می‌کنی؟", "حتماً. سقف هزینه‌ی روزانه‌ت رو بگو تا برات هشدار بذارم."],
    ];

    let timer: number | undefined;
    let typeTimer: number | undefined;
    let selected = 0;

    function chat(index: number) {
      if (typeTimer) window.clearTimeout(typeTimer);
      if (timer) window.clearTimeout(timer);
      selected = index;
      all(".choice").forEach((b, i) => b.setAttribute("aria-pressed", String(index === i)));
      if (!questionEl || !answerEl) return;
      const target = answerEl.lastElementChild as HTMLElement | null;
      questionEl.textContent = topics[index][0];
      if (target) target.textContent = topics[index][1];
      answerEl.hidden = true;
      $(".typing")?.remove();
      answerEl.removeAttribute("aria-label");
      target?.removeAttribute("aria-hidden");
      if (reduced.matches) {
        answerEl.hidden = false;
        return;
      }
      const typing = document.createElement("div");
      typing.className = "bubble reply typing";
      typing.setAttribute("aria-hidden", "true");
      typing.innerHTML = "<i></i><i></i><i></i>";
      $(".messages")?.append(typing);
      questionEl.animate([{ opacity: 0, transform: "translateY(9px)" }, { opacity: 1, transform: "none" }], { duration: 330 });
      timer = window.setTimeout(() => {
        typing.remove();
        if (!target || !answerEl) return;
        const text = topics[index][1];
        target.textContent = "";
        answerEl.hidden = false;
        answerEl.setAttribute("aria-label", text);
        target.setAttribute("aria-hidden", "true");
        let pos = 0;
        const write = () => {
          target.textContent = text.slice(0, ++pos);
          if (pos < text.length) typeTimer = window.setTimeout(write, 29);
        };
        write();
      }, 720);
    }

    cleanups.push(() => {
      if (timer) window.clearTimeout(timer);
      if (typeTimer) window.clearTimeout(typeTimer);
    });

    all(".choice").forEach((button, i) => on(button, "click", () => chat(i)));

    const observers: IntersectionObserver[] = [];
    if ("IntersectionObserver" in window) {
      if (!reduced.matches) {
        root.classList.add("motion");
        const appear = new IntersectionObserver(
          (entries, obs) =>
            entries.forEach((entry) => {
              if (entry.isIntersecting) {
                entry.target.classList.add("in");
                obs.unobserve(entry.target);
              }
            }),
          { rootMargin: "0px 0px 24px 0px" },
        );
        observers.push(appear);
        all<HTMLElement>(".grid>article,.platforms>article,.steps li").forEach((el) => {
          el.classList.add("reveal");
          const idx = el.parentNode ? Array.from(el.parentNode.children).indexOf(el) : 0;
          el.style.transitionDelay = `${(idx % 3) * 90}ms`;
        });
        all(".reveal").forEach((el) => appear.observe(el));

        const chatBox = $(".chat");
        if (chatBox) {
          const play = new IntersectionObserver(
            (entries) => {
              if (entries[0]?.isIntersecting) {
                chat(selected);
                play.disconnect();
              }
            },
            { threshold: 0.55 },
          );
          play.observe(chatBox);
          observers.push(play);
        }
      }
      const navSpy = new IntersectionObserver(
        (entries) =>
          entries.forEach((entry) => {
            const link = menu?.querySelector(`a[href="#${entry.target.id}"]`);
            if (link) link.classList.toggle("on", entry.isIntersecting);
          }),
        { rootMargin: "-18% 0px -55% 0px" },
      );
      all("main>section[id]").forEach((section) => navSpy.observe(section));
      observers.push(navSpy);
    }

    all<HTMLDetailsElement>("details").forEach((d) =>
      on(d, "toggle", () => {
        if (d.open) {
          all<HTMLDetailsElement>("details").forEach((other) => {
            if (other !== d) other.open = false;
          });
        }
      }),
    );

    all(".graph path[stroke-width],.sparkline path").forEach((p) => p.setAttribute("pathLength", "1"));

    const belt = $(".belt");
    if (belt && belt.children.length === 1 && belt.firstElementChild) {
      const twin = belt.firstElementChild.cloneNode(true) as HTMLElement;
      twin.setAttribute("aria-hidden", "true");
      belt.append(twin);
    }

    const pauseBtn = $(".pause");
    const marquee = $(".marquee");
    on(pauseBtn, "click", () => {
      if (!marquee || !pauseBtn) return;
      const stopped = marquee.classList.toggle("paused");
      pauseBtn.setAttribute("aria-pressed", String(stopped));
      pauseBtn.setAttribute("aria-label", stopped ? "ادامه حرکت فهرست" : "توقف حرکت فهرست");
    });

    const steps = $<HTMLElement>(".steps");
    const topbar = $(".top");
    const progress = $<HTMLElement>(".lp-progress");
    let queued = false;
    let rafId = 0;

    const sync = () => {
      queued = false;
      topbar?.classList.toggle("compact", window.scrollY > 45);
      if (reduced.matches) return;
      if (steps) {
        const rect = steps.getBoundingClientRect();
        const pct = Math.max(0, Math.min(1, (window.innerHeight * 0.87 - rect.top) / Math.max(rect.height * 0.83, 1)));
        steps.style.setProperty("--pct", String(pct));
      }
      if (progress) {
        const ratio = Math.min(1, window.scrollY / Math.max(document.documentElement.scrollHeight - window.innerHeight, 1));
        progress.style.transform = `scaleX(${ratio})`;
      }
    };
    const queue = () => {
      if (!queued) {
        queued = true;
        rafId = window.requestAnimationFrame(sync);
      }
    };
    on(window, "scroll", queue, { passive: true });
    on(window, "resize", queue);
    sync();

    const fine = window.matchMedia("(hover:hover) and (pointer:fine)");
    const movable = () => fine.matches && !reduced.matches;
    const hero = $<HTMLElement>(".hero");
    const screenPanel = $<HTMLElement>(".screen");
    const tilts = [screenPanel, $<HTMLElement>(".ai"), $<HTMLElement>(".sms"), $<HTMLElement>(".dots")];

    on(hero, "pointermove", (e) => {
      if (!movable() || !hero || !screenPanel) return;
      const pe = e as PointerEvent;
      const r = hero.getBoundingClientRect();
      const x = pe.clientX / r.width - 0.5;
      const y = (pe.clientY - r.top) / r.height - 0.5;
      screenPanel.style.transform = `perspective(1550px) rotateY(${x * 9}deg) rotateX(${-y * 7}deg)`;
      [30, -26, 24].forEach((v, i) => {
        const el = tilts[i + 1];
        if (el) el.style.transform = `translate3d(${v * x}px,${v * y}px,0)`;
      });
    });
    on(hero, "pointerleave", () => {
      tilts.forEach((el) => {
        if (el) el.style.transform = "";
      });
    });

    all<HTMLElement>(".card").forEach((el) => {
      const spot = document.createElement("span");
      spot.className = "spot";
      spot.setAttribute("aria-hidden", "true");
      el.append(spot);
      on(el, "pointermove", (e) => {
        if (!movable()) return;
        const pe = e as PointerEvent;
        const r = el.getBoundingClientRect();
        spot.style.transform = `translate3d(${pe.clientX - r.left - 205}px,${pe.clientY - r.top - 205}px,0)`;
      });
    });

    all<HTMLElement>(".primary,.final .btn").forEach((b) => {
      on(b, "pointermove", (e) => {
        if (!movable()) return;
        const pe = e as PointerEvent;
        const r = b.getBoundingClientRect();
        b.style.translate = `${(pe.clientX - r.left - r.width / 2) * 0.1}px ${(pe.clientY - r.top - r.height / 2) * 0.18}px`;
      });
      on(b, "pointerleave", () => {
        b.style.translate = "";
      });
    });

    const faNumber = new Intl.NumberFormat("fa-IR");
    const runs = new WeakMap<Element, number>();
    function count(el: Element, to: number, from = 0, pad = false) {
      const prev = runs.get(el);
      if (prev) window.cancelAnimationFrame(prev);
      const start = performance.now();
      const frame = (time: number) => {
        const t = reduced.matches ? 1 : Math.max(0, Math.min(1, (time - start) / 980));
        const val = Math.round(from + (to - from) * (1 - (1 - t) ** 3));
        el.textContent = (pad ? "۰" : "") + faNumber.format(val);
        if (t < 1) runs.set(el, window.requestAnimationFrame(frame));
      };
      frame(start);
    }

    if ("IntersectionObserver" in window && !reduced.matches) {
      const stepBadges = all<Element>(".steps li b");
      const counts = new IntersectionObserver((entries) =>
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          counts.unobserve(entry.target);
          count(entry.target, stepBadges.indexOf(entry.target) + 1, 0, true);
        }),
      );
      stepBadges.forEach((el) => counts.observe(el));
      observers.push(counts);
    }

    const trial = $<HTMLInputElement>("#lp-trial");
    const tryForm = $<HTMLFormElement>("#lp-tryBalance");
    const amountEl = $("#lp-amount");
    const liveCard = $<HTMLElement>(".livecard");
    let last = 0;

    on(trial, "input", () => trial?.setCustomValidity(""));
    on(tryForm, "submit", (e) => {
      e.preventDefault();
      if (!trial || !amountEl) return;
      const raw = trial.value
        .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
        .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
        .replace(/[ ,٬]/g, "");
      if (!/^\d{1,12}$/.test(raw)) {
        trial.setCustomValidity("مبلغ رو با رقم و بدون اعشار وارد کن.");
        trial.reportValidity();
        return;
      }
      count(amountEl, Number(raw), last);
      last = Number(raw);
      trial.value = faNumber.format(last);
      if (!reduced.matches && liveCard) {
        liveCard.animate(
          [{ transform: "rotate(-3deg)" }, { transform: "rotate(-1deg) scale(1.046)" }, { transform: "rotate(-3deg)" }],
          { duration: 550 },
        );
      }
    });

    if (Intl.DateTimeFormat.supportedLocalesOf("fa-IR").length) {
      const date = new Date();
      const opts: Intl.DateTimeFormatOptions = { timeZone: "Asia/Tehran", calendar: "persian" };
      const label = new Intl.DateTimeFormat("fa-IR", { ...opts, month: "long", day: "numeric" });
      const day = Number(new Intl.DateTimeFormat("fa-IR", { ...opts, day: "numeric", numberingSystem: "latn" }).format(date));
      const dashStrong = $(".dashhead strong");
      if (dashStrong && Number.isFinite(day) && label.resolvedOptions().calendar === "persian") {
        const chip = document.createElement("span");
        const n = document.createElement("b");
        chip.setAttribute("aria-label", label.format(date));
        n.setAttribute("aria-hidden", "true");
        chip.append(n, " " + new Intl.DateTimeFormat("fa-IR", { ...opts, month: "long" }).format(date));
        dashStrong.after(chip);
        count(n, day, 1);
      }
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      observers.forEach((obs) => obs.disconnect());
      cleanups.forEach((fn) => fn());
    };
  }, [onStart]);

  return (
    <div
      ref={rootRef}
      className="landing-root"
      dir="rtl"
      dangerouslySetInnerHTML={{ __html: LANDING_HTML }}
    />
  );
}
