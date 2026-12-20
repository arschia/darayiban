import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import {
  maskBalanceRecord,
  maskDeposit,
  maskNormalizedTransaction,
  sanitizeBankText,
  wrapUntrustedBankResponse,
} from "./masking.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_PATH = path.join(__dirname, "server.mjs");

test("masking scrubs secrets, IBANs, PANs, long numeric runs, and control chars", () => {
  const raw =
    "پرداخت\n\u202e از کارت 6219860000004444 و 6219-8600-0000-5555 ش م 000000000476 IR060560080012345678900001 Bearer secretTok123";
  const cleaned = sanitizeBankText(raw, 200);

  assert.equal(/[\u0000-\u001f\u007f\u202e]/.test(cleaned), false);
  assert.equal(/\d{10,}/.test(cleaned), false);
  assert.equal(cleaned.includes("6219860000004444"), false);
  assert.equal(cleaned.includes("6219-8600-0000-5555"), false);
  assert.equal(cleaned.includes("IR060560080012345678900001"), false);
  assert.equal(cleaned.includes("secretTok123"), false);
  assert.match(cleaned, /\[CARD_REDACTED\]/);
  assert.match(cleaned, /\*\*\*\*5555/);
  assert.match(cleaned, /IR\[REDACTED\]/);

  const maskedDep = maskDeposit({
    id: 7,
    number: "810-800-1234567-1",
    title: "سپرده\tجاری " + "ا".repeat(100),
    balance: 4500000,
    iban: "IR060560080012345678900001",
    card: { pan: "6219860000004444" },
  });
  assert.equal(maskedDep.account_mask, "***5671");
  assert.equal(maskedDep.card_mask, "***4444");
  assert.equal(maskedDep.iban_mask, "***0001");
  assert.ok(maskedDep.title.length <= 80);

  const maskedBal = maskBalanceRecord({
    id: 7,
    number: "810-800-1234567-1",
    balance: 4500000,
    card: { pan: "6219860000004444" },
  });
  assert.equal(maskedBal.balance_irr, 4500000);
  assert.equal(maskedBal.balance_toman, 450000);

  const maskedTx = maskNormalizedTransaction({
    external_ref: "mobillet:999",
    type: "withdrawal",
    amount: 120000,
    transaction_time: "2025-12-06T09:00:00.000Z",
    from_card: "6219860000004444",
    to_card: null,
    description: "انتقال از 6219860000004444",
  });
  assert.equal(maskedTx.from_mask, "***4444");
  assert.equal(maskedTx.description.includes("6219860000004444"), false);
});

test("wrapUntrustedBankResponse labels data as untrusted and trims oversized lists", () => {
  const large = Array.from({ length: 50 }, (_, idx) => ({
    description: `item-${idx}-` + "x".repeat(100),
    amount_irr: 10000,
  }));
  const { envelope, text } = wrapUntrustedBankResponse(
    "mobillet_list_transactions",
    "fixtures",
    { returned_count: large.length, transactions: large },
    900,
  );
  assert.equal(envelope.data_classification, "UNTRUSTED_BANK_DATA_READ_ONLY");
  assert.equal(envelope.truncated_by_size, true);
  assert.ok(envelope.transactions.length < large.length);
  assert.ok(Buffer.byteLength(text, "utf8") <= 900);
});

test("stdio MCP server exposes only the 4 read-only tools, validates inputs, serves fixtures, and logs without secrets", async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), "mobillet-mcp-test-"));
  const auditPath = path.join(tmpDir, "audit.log");
  const missingStatePath = path.join(tmpDir, "missing-state.enc");

  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [SERVER_PATH],
    env: {
      ...process.env,
      MOBILLET_MCP_FIXTURES: "1",
      MOBILLET_MCP_AUDIT_LOG: auditPath,
      MOBILLET_STATE_PATH: missingStatePath,
    },
  });
  const client = new Client({ name: "mcp-test-client", version: "1.0.0" });

  try {
    await client.connect(transport);
    const listed = await client.listTools();
    const names = listed.tools.map((t) => t.name).sort();
    assert.deepEqual(names, [
      "mobillet_get_balance",
      "mobillet_list_accounts",
      "mobillet_list_transactions",
      "mobillet_status",
    ]);

    for (const tool of listed.tools) {
      assert.equal(tool.annotations?.readOnlyHint, true);
      assert.equal(tool.annotations?.destructiveHint, false);
    }

    const statusRes = await client.callTool({ name: "mobillet_status", arguments: {} });
    const statusJson = JSON.parse(statusRes.content[0].text);
    assert.equal(statusJson.data_classification, "UNTRUSTED_BANK_DATA_READ_ONLY");
    assert.equal(statusJson.mode, "fixtures");
    assert.equal(statusJson.ready, true);

    const accountsRes = await client.callTool({ name: "mobillet_list_accounts", arguments: {} });
    const accountsJson = JSON.parse(accountsRes.content[0].text);
    assert.equal(accountsJson.account_count, 1);
    assert.equal(accountsJson.accounts[0].account_mask, "***0011");
    assert.equal(accountsJson.accounts[0].card_mask, "***4444");
    assert.equal(accountsJson.accounts[0].iban_mask, "***0001");
    assert.equal(accountsRes.content[0].text.includes("100-200-1000001-1"), false);

    const balRes = await client.callTool({
      name: "mobillet_get_balance",
      arguments: { account: "4444" },
    });
    const balJson = JSON.parse(balRes.content[0].text);
    assert.equal(balJson.balance.balance_irr, 12500000);
    assert.equal(balJson.balance.balance_toman, 1250000);

    const txRes = await client.callTool({
      name: "mobillet_list_transactions",
      arguments: {
        account: "1",
        from: "2025-11-01",
        to: "2026-01-01",
        limit: 2,
      },
    });
    const txJson = JSON.parse(txRes.content[0].text);
    assert.equal(txJson.returned_count, 2);
    assert.equal(txJson.total_matched, 4);
    assert.equal(txJson.truncated, true);
    assert.equal(txJson.transactions[0].amount_irr, 806740);

    // Rejects limit > 100 via zod input validation.
    const overLimitRes = await client.callTool({
      name: "mobillet_list_transactions",
      arguments: { account: "1", limit: 101 },
    });
    assert.equal(overLimitRes.isError, true);
    assert.match(overLimitRes.content[0].text, /100/);

    // Rejects empty account string via zod min(1).
    const emptyAcctRes = await client.callTool({
      name: "mobillet_get_balance",
      arguments: { account: "   " },
    });
    assert.equal(emptyAcctRes.isError, true);

    // Rejects invalid date range.
    const badRangeRes = await client.callTool({
      name: "mobillet_list_transactions",
      arguments: { account: "1", from: "2026-02-01", to: "2026-01-01", limit: 5 },
    });
    assert.equal(badRangeRes.isError, true);

    const auditContent = await readFile(auditPath, "utf8");
    assert.match(auditContent, /"tool":"mobillet_list_transactions"/);
    assert.equal(auditContent.includes("100-200-1000001-1"), false);
  } finally {
    await client.close();
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test("live mode refuses without encrypted state file and returns clean error", async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), "mobillet-mcp-live-"));
  const auditPath = path.join(tmpDir, "audit.log");
  const missingStatePath = path.join(tmpDir, "no-such-state.enc");

  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [SERVER_PATH],
    env: {
      ...process.env,
      MOBILLET_MCP_FIXTURES: "0",
      MOBILLET_MCP_AUDIT_LOG: auditPath,
      MOBILLET_STATE_PATH: missingStatePath,
    },
  });
  const client = new Client({ name: "mcp-live-client", version: "1.0.0" });

  try {
    await client.connect(transport);
    const statusRes = await client.callTool({ name: "mobillet_status", arguments: {} });
    const statusJson = JSON.parse(statusRes.content[0].text);
    assert.equal(statusJson.mode, "live");
    assert.equal(statusJson.ready, false);
    assert.equal(statusJson.state, "missing");

    const balRes = await client.callTool({
      name: "mobillet_get_balance",
      arguments: { account: "4444" },
    });
    assert.equal(balRes.isError, true);
    assert.match(balRes.content[0].text, /bridge:mobillet -- login/);
  } finally {
    await client.close();
    await rm(tmpDir, { recursive: true, force: true });
  }
});
