import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  clearMobilletState,
  loadMobilletState,
  saveMobilletState,
} from "../lib/mobillet-state.ts";

test("encrypts, loads, and securely wipes Mobillet state with env key or scrypt passphrase", async () => {
  const tmpDir = path.join(os.tmpdir(), `darayiban-state-test-${Date.now()}`);
  const statePath = path.join(tmpDir, "mobillet-state.enc");
  const prevKey = process.env.MOBILLET_STATE_KEY;

  try {
    delete process.env.MOBILLET_STATE_KEY;
    const sample = {
      deviceUid: "dev-abc",
      accessToken: "secret-access-token",
      trustedDevice: true,
      cookies: { sid: "cookie-val" },
      lastSyncAt: "2026-12-20T00:00:00.000Z",
    };

    // Scrypt passphrase mode
    await saveMobilletState(sample, { statePath, passphrase: "strong-passphrase-123" });
    const rawFile = await readFile(statePath, "utf8");
    assert.doesNotMatch(rawFile, /secret-access-token/);
    assert.doesNotMatch(rawFile, /cookie-val/);

    await assert.rejects(() => loadMobilletState({ statePath, passphrase: "wrong-password" }));
    const loaded = await loadMobilletState({ statePath, passphrase: "strong-passphrase-123" });
    assert.deepEqual(loaded, sample);

    // Env key mode
    process.env.MOBILLET_STATE_KEY = "env-state-key-at-least-16-chars";
    await saveMobilletState(sample, { statePath });
    const loadedByEnv = await loadMobilletState({ statePath });
    assert.deepEqual(loadedByEnv, sample);

    // Secure delete
    const wiped = await clearMobilletState({ statePath });
    assert.equal(wiped, true);
    assert.equal(existsSync(statePath), false);
    assert.equal(await loadMobilletState({ statePath }), null);
  } finally {
    if (prevKey === undefined) delete process.env.MOBILLET_STATE_KEY;
    else process.env.MOBILLET_STATE_KEY = prevKey;
    await rm(tmpDir, { recursive: true, force: true });
  }
});
