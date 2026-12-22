import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, copyFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { apk, tag, versionName, validatePin, releaseUrl } from "../lib/android-release.ts";

test("Android metadata rejects pins from a different version", () => {
  assert.equal(tag, "android-v" + versionName);
  assert.ok(releaseUrl.endsWith("/" + tag + "/" + apk));
  const valid = { asset: apk, size: 10, sha256: "a".repeat(64) };
  assert.equal(validatePin(valid), valid);
  for (const invalid of [{asset:"previous.apk"}, {size:0}, {sha256:"bad"}]) {
    assert.throws(() => validatePin({...valid,...invalid}));
  }
});

test("web publication never falls back to a cached installer", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "darayiban-"));
  t.after(() => rmSync(cwd, {recursive:true,force:true}));
  for (const dir of ["lib","scripts","public/downloads"]) mkdirSync(join(cwd,dir),{recursive:true});
  for (const path of ["android-version.json","lib/android-release.ts","scripts/prepare-android-download.mjs"])
    copyFileSync(path,join(cwd,path));
  writeFileSync(join(cwd,"package.json"),'{"type":"module"}');
  const stale = join(cwd,"public/downloads/darayiban-android.apk");
  const target = join(cwd,"public/downloads",apk);
  const pin = join(cwd,"android-download.json");
  const run = (status,body) => execFileSync(process.execPath, ["--input-type=module","-e",
    'globalThis.fetch=async()=>new Response('+JSON.stringify(body)+',{status:'+status+'});await import("./scripts/prepare-android-download.mjs")'
  ],{cwd,stdio:"pipe"});
  writeFileSync(stale,"old");
  writeFileSync(pin,"null");
  run(404,"");
  assert.ok(!existsSync(stale) && !existsSync(target));
  writeFileSync(pin,JSON.stringify({asset:apk,size:3,sha256:createHash("sha256").update("new").digest("hex")}));
  run(200,"new");
  assert.equal(readFileSync(target,"utf8"),"new");
  for (const [status,body] of [[404,""],[200,"old"],[200,"bad size"]]){
    assert.throws(()=>run(status,body));
    assert.ok(!existsSync(target));
  }
});
