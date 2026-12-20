import { existsSync } from "node:fs";
import { appendFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  MobilletError,
  fetchMobilletTransactionsRange,
  getSessionState,
  mobilletRequest,
  normalizeMobilletTransaction,
  redactSecrets,
} from "../../lib/mobillet.ts";
import {
  defaultMobilletStatePath,
  loadMobilletState,
} from "../../lib/mobillet-state.ts";
import {
  DEFAULT_MAX_OUTPUT_BYTES,
  findDepositByAccountQuery,
  maskBalanceRecord,
  maskDeposit,
  maskLast4,
  maskNormalizedTransaction,
  sanitizeBankText,
  wrapUntrustedBankResponse,
} from "./masking.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_FIXTURES_DIR = path.resolve(__dirname, "..", "..", "tests", "fixtures", "mobillet");
const MIN_UPSTREAM_GAP_MS = 1000;

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

function parseBoundaryDate(input, boundary) {
  if (!input) return null;
  const trimmed = input.trim();
  const isoCandidate = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
    ? `${trimmed}${boundary === "start" ? "T00:00:00+03:30" : "T23:59:59.999+03:30"}`
    : trimmed;
  const ts = Date.parse(isoCandidate);
  if (!Number.isFinite(ts)) {
    throw new Error(`Invalid '${boundary === "start" ? "from" : "to"}' date format.`);
  }
  return ts;
}

async function appendAuditEntry(auditLogPath, entry) {
  try {
    await mkdir(path.dirname(auditLogPath), { recursive: true, mode: 0o700 });
    const safeLine = redactSecrets(JSON.stringify({ ts: new Date().toISOString(), ...entry }));
    await appendFile(auditLogPath, `${safeLine}\n`, { encoding: "utf8", mode: 0o600 });
  } catch {
    // Audit logging must stay non-fatal and silent on stdout.
  }
}

export function createMobilletMcpServer(options = {}) {
  const fixtureMode =
    options.fixtureMode ?? process.env.MOBILLET_MCP_FIXTURES?.trim() === "1";
  const fixturesDir = options.fixturesDir ?? DEFAULT_FIXTURES_DIR;
  const statePath =
    options.statePath ??
    (process.env.MOBILLET_STATE_PATH?.trim() || defaultMobilletStatePath());
  const auditLogPath =
    options.auditLogPath ??
    (process.env.MOBILLET_MCP_AUDIT_LOG?.trim() ||
      path.join(path.dirname(defaultMobilletStatePath()), "mobillet-mcp-audit.log"));
  const maxOutputBytes = options.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES;
  const fetchImpl = options.fetchImpl;
  const minUpstreamGapMs = options.minUpstreamGapMs ?? MIN_UPSTREAM_GAP_MS;

  let lastUpstreamCallAt = 0;
  let serialQueue = Promise.resolve();

  function runSequentially(fn) {
    const task = serialQueue.then(fn, fn);
    serialQueue = task.catch(() => {});
    return task;
  }

  async function paceUpstream() {
    const elapsed = Date.now() - lastUpstreamCallAt;
    if (lastUpstreamCallAt > 0 && elapsed < minUpstreamGapMs) {
      await new Promise((resolve) => setTimeout(resolve, minUpstreamGapMs - elapsed));
    }
    lastUpstreamCallAt = Date.now();
  }

  async function readFixtureJson(name) {
    const raw = await readFile(path.join(fixturesDir, name), "utf8");
    return JSON.parse(raw);
  }

  async function loadLiveSessionOrThrow() {
    if (!existsSync(statePath)) {
      throw new MobilletError(
        "No Mobillet session state found. Run 'npm run bridge:mobillet -- login' locally first.",
        401,
        "SESSION_MISSING",
      );
    }
    const state = await loadMobilletState({ statePath });
    if (!state) {
      throw new MobilletError(
        "Mobillet session state is empty. Run 'npm run bridge:mobillet -- login' locally first.",
        401,
        "SESSION_MISSING",
      );
    }
    const status = getSessionState(state);
    if (!status.loggedIn) {
      throw new MobilletError(
        `Mobillet session is not active (state: ${status.state}). Run 'npm run bridge:mobillet -- login' locally.`,
        401,
        "SESSION_INACTIVE",
      );
    }
    return state;
  }

  async function getDeposits() {
    if (fixtureMode) {
      const data = await readFixtureJson("deposits.json");
      return Array.isArray(data.deposits) ? data.deposits : [];
    }
    return runSequentially(async () => {
      const session = await loadLiveSessionOrThrow();
      await paceUpstream();
      const data = await mobilletRequest(session, "account/deposits", { fetchImpl });
      return Array.isArray(data.deposits) ? data.deposits : [];
    });
  }

  function errorResult(tool, err) {
    const message =
      err instanceof Error ? sanitizeBankText(err.message, 220) : "Unexpected Mobillet MCP error.";
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              tool,
              ok: false,
              error: message,
              code: err instanceof MobilletError ? err.code ?? err.status : "ERROR",
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  async function executeTool(toolName, accountHint, fn) {
    const started = Date.now();
    const mode = fixtureMode ? "fixtures" : "live";
    try {
      const payload = await fn(mode);
      const { text } = wrapUntrustedBankResponse(toolName, mode, payload, maxOutputBytes);
      await appendAuditEntry(auditLogPath, {
        tool: toolName,
        mode,
        status: "ok",
        durationMs: Date.now() - started,
        ...(accountHint ? { accountMask: maskLast4(accountHint) } : {}),
      });
      return { content: [{ type: "text", text }] };
    } catch (err) {
      await appendAuditEntry(auditLogPath, {
        tool: toolName,
        mode,
        status: "error",
        durationMs: Date.now() - started,
        errorCode: err instanceof MobilletError ? String(err.code ?? err.status) : "ERROR",
        ...(accountHint ? { accountMask: maskLast4(accountHint) } : {}),
      });
      return errorResult(toolName, err);
    }
  }

  const server = new McpServer({
    name: "darayiban-mobillet-mcp",
    version: "0.1.0",
  });

  server.registerTool(
    "mobillet_status",
    {
      description:
        "Read-only check of local Mobillet session or fixture mode status. Returns no secrets or bank credentials.",
      inputSchema: {},
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async () =>
      executeTool("mobillet_status", null, async () => {
        if (fixtureMode) {
          return {
            ready: true,
            logged_in: true,
            state: "fixtures_ready",
            read_only: true,
          };
        }
        if (!existsSync(statePath)) {
          return {
            ready: false,
            logged_in: false,
            state: "missing",
            read_only: true,
            hint: "Run 'npm run bridge:mobillet -- login' in PowerShell first.",
          };
        }
        try {
          const state = await loadMobilletState({ statePath });
          const sessionStatus = getSessionState(state);
          return {
            ready: sessionStatus.loggedIn,
            logged_in: sessionStatus.loggedIn,
            state: sessionStatus.state,
            trusted_device: sessionStatus.trustedDevice,
            last_sync_at: state?.lastSyncAt ?? null,
            last_summary: state?.lastSummary ?? null,
            last_error: state?.lastError ? sanitizeBankText(state.lastError, 160) : null,
            read_only: true,
          };
        } catch (err) {
          const reason = err instanceof Error ? sanitizeBankText(err.message, 160) : "state_unreadable";
          return {
            ready: false,
            logged_in: false,
            state: "locked_or_unreadable",
            read_only: true,
            hint: reason,
          };
        }
      }),
  );

  server.registerTool(
    "mobillet_list_accounts",
    {
      description:
        "List Saman Bank deposits in read-only masked form (only last 4 digits of account, card, and IBAN are returned).",
      inputSchema: {},
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async () =>
      executeTool("mobillet_list_accounts", null, async () => {
        const deposits = await getDeposits();
        const accounts = deposits.map((deposit, idx) => maskDeposit(deposit, idx));
        return {
          account_count: accounts.length,
          accounts,
        };
      }),
  );

  server.registerTool(
    "mobillet_get_balance",
    {
      description:
        "Get masked read-only balance for one Saman Bank deposit (by account_id, ***last4 mask, last 4 digits, or deposit number).",
      inputSchema: {
        account: z
          .string()
          .trim()
          .min(1, "account is required")
          .max(64, "account query is too long"),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ account }) =>
      executeTool("mobillet_get_balance", account, async () => {
        const deposits = await getDeposits();
        const matched = findDepositByAccountQuery(deposits, account);
        if (!matched) {
          throw new MobilletError("Matched Saman account was not found.", 404, "ACCOUNT_NOT_FOUND");
        }
        if ("ambiguous" in matched) {
          throw new MobilletError(
            "Multiple deposits share those digits; pass the exact account_id from mobillet_list_accounts.",
            409,
            "ACCOUNT_AMBIGUOUS",
          );
        }
        const index = deposits.indexOf(matched);
        return {
          balance: maskBalanceRecord(matched, index >= 0 ? index : 0),
        };
      }),
  );

  server.registerTool(
    "mobillet_list_transactions",
    {
      description:
        "Read-only list of masked normalized Saman Bank transactions for a deposit, capped at 100 rows and filtered by optional ISO dates.",
      inputSchema: {
        account: z
          .string()
          .trim()
          .min(1, "account is required")
          .max(64, "account query is too long"),
        from: z
          .string()
          .trim()
          .regex(/^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?)?$/)
          .max(40)
          .optional(),
        to: z
          .string()
          .trim()
          .regex(/^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?)?$/)
          .max(40)
          .optional(),
        limit: z.number().int().min(1).max(100).default(20),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ account, from, to, limit }) =>
      executeTool("mobillet_list_transactions", account, async () => {
        const fromMs = parseBoundaryDate(from, "start");
        const toMs = parseBoundaryDate(to, "end");
        if (fromMs !== null && toMs !== null && fromMs > toMs) {
          throw new MobilletError("'from' date must be earlier than or equal to 'to' date.", 400, "INVALID_RANGE");
        }

        const deposits = await getDeposits();
        const matched = findDepositByAccountQuery(deposits, account);
        if (!matched) {
          throw new MobilletError("Matched Saman account was not found.", 404, "ACCOUNT_NOT_FOUND");
        }
        if ("ambiguous" in matched) {
          throw new MobilletError(
            "Multiple deposits share those digits; pass the exact account_id from mobillet_list_accounts.",
            409,
            "ACCOUNT_AMBIGUOUS",
          );
        }

        const panDigits = String(matched.card?.pan ?? matched.card?.securePan ?? "").replace(/\D/g, "");
        const hint = panDigits.length >= 4 ? panDigits.slice(-4) : undefined;
        let normalizedRows = [];
        let truncatedUpstream = false;

        if (fixtureMode) {
          const pages = await Promise.all([
            readFixtureJson("transactions-page-0.json"),
            readFixtureJson("transactions-page-1.json"),
          ]);
          const seen = new Set();
          for (const pageData of pages) {
            const elements = Array.isArray(pageData.elements) ? pageData.elements : [];
            for (const el of elements) {
              const row = normalizeMobilletTransaction(el, matched.number, hint);
              if (row && !seen.has(row.external_ref)) {
                seen.add(row.external_ref);
                normalizedRows.push(row);
              }
            }
          }
        } else {
          const result = await runSequentially(async () => {
            const session = await loadLiveSessionOrThrow();
            await paceUpstream();
            return fetchMobilletTransactionsRange(session, {
              depositNumber: matched.number,
              accountHint: hint,
              fromDate: fromMs !== null ? Math.floor(fromMs / 1000) : undefined,
              toDate: toMs !== null ? Math.floor(toMs / 1000) : undefined,
              pageSize: Math.min(100, Math.max(limit, 50)),
              maxPages: Math.max(1, Math.min(5, Math.ceil(limit / 20))),
              delayMs: minUpstreamGapMs,
              fetchImpl,
            });
          });
          normalizedRows = result.transactions;
          truncatedUpstream = result.truncated;
        }

        const filtered = normalizedRows.filter((row) => {
          const ts = Date.parse(row.transaction_time);
          if (!Number.isFinite(ts)) return false;
          if (fromMs !== null && ts < fromMs) return false;
          if (toMs !== null && ts > toMs) return false;
          return true;
        });

        const capped = filtered.slice(0, limit).map(maskNormalizedTransaction);
        return {
          account: maskDeposit(matched, Math.max(0, deposits.indexOf(matched))),
          total_matched: filtered.length,
          returned_count: capped.length,
          truncated: truncatedUpstream || filtered.length > limit,
          transactions: capped,
        };
      }),
  );

  return server;
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  const server = createMobilletMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
