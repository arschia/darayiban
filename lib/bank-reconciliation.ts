export const MATCH_WINDOW_MS = 20 * 60 * 1000;

export type IncomingBankTransaction = {
  external_ref: string;
  type: "deposit" | "withdrawal";
  amount: number;
  currency: "IRR";
  bank_name: string;
  transaction_time: string;
  description: string | null;
  from_card: string | null;
  to_card: string | null;
  category: string;
  tags: string[];
  source: "import";
};

export type ExistingTransactionCandidate = {
  id: string;
  type: "deposit" | "withdrawal";
  amount: number | string;
  bank_name: string | null;
  transaction_time: string;
  external_ref: string | null;
  deleted_at: string | null;
  source: string | null;
};

export type ExistingLink = {
  bank_ref: string;
  transaction_id: string;
};

export type ReconciliationDecision =
  | { action: "skip"; row: IncomingBankTransaction; reason: "already_imported" | "already_linked" }
  | { action: "link"; row: IncomingBankTransaction; targetTransactionId: string; deltaMs: number }
  | { action: "ambiguous"; row: IncomingBankTransaction; candidateIds: string[]; reason: string }
  | { action: "insert"; row: IncomingBankTransaction };

export type ReconciliationPlan = {
  decisions: ReconciliationDecision[];
  counts: {
    inserted: number;
    linked: number;
    skipped: number;
    ambiguous: number;
  };
};

export function planBankReconciliation(
  incoming: IncomingBankTransaction[],
  existingTransactions: ExistingTransactionCandidate[],
  existingLinks: ExistingLink[],
): ReconciliationPlan {
  const existingRefs = new Set(
    existingTransactions
      .map((item) => item.external_ref)
      .filter((ref): ref is string => Boolean(ref)),
  );
  const linkedBankRefs = new Set(existingLinks.map((link) => link.bank_ref));
  const linkedTxIds = new Set(existingLinks.map((link) => link.transaction_id));

  // Only active, unlinked non-deleted rows (typically SMS or manual) are eligible for linking.
  const activePool = existingTransactions.filter(
    (item) => item.deleted_at === null && !linkedTxIds.has(item.id),
  );

  const decisionsByRef = new Map<string, ReconciliationDecision>();
  const pending: IncomingBankTransaction[] = [];
  const seenInBatch = new Set<string>();

  for (const row of incoming) {
    if (seenInBatch.has(row.external_ref)) continue;
    seenInBatch.add(row.external_ref);

    if (linkedBankRefs.has(row.external_ref)) {
      decisionsByRef.set(row.external_ref, {
        action: "skip",
        row,
        reason: "already_linked",
      });
      continue;
    }
    if (existingRefs.has(row.external_ref)) {
      decisionsByRef.set(row.external_ref, {
        action: "skip",
        row,
        reason: "already_imported",
      });
      continue;
    }
    pending.push(row);
  }

  // Group pending rows by (bank_name, type, amount) to resolve one-to-one matches and collisions cleanly.
  const groups = new Map<string, IncomingBankTransaction[]>();
  for (const row of pending) {
    const key = `${row.bank_name}|${row.type}|${Math.round(row.amount)}`;
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }

  for (const groupRows of groups.values()) {
    const rowTimes = groupRows.map((row) => Date.parse(row.transaction_time));
    const minT = Math.min(...rowTimes) - MATCH_WINDOW_MS;
    const maxT = Math.max(...rowTimes) + MATCH_WINDOW_MS;

    const candidates = activePool.filter((cand) => {
      if (cand.bank_name !== groupRows[0].bank_name) return false;
      if (cand.type !== groupRows[0].type) return false;
      if (Math.round(Number(cand.amount)) !== Math.round(groupRows[0].amount)) return false;
      const ts = Date.parse(cand.transaction_time);
      return Number.isFinite(ts) && ts >= minT && ts <= maxT;
    });

    if (candidates.length === 0) {
      for (const row of groupRows) {
        decisionsByRef.set(row.external_ref, { action: "insert", row });
      }
      continue;
    }

    // Build all valid edges within MATCH_WINDOW_MS.
    const rowMatches = groupRows.map((row) => {
      const rTime = Date.parse(row.transaction_time);
      return candidates
        .map((cand) => ({
          cand,
          deltaMs: Math.abs(Date.parse(cand.transaction_time) - rTime),
        }))
        .filter((edge) => edge.deltaMs <= MATCH_WINDOW_MS)
        .sort((a, b) => a.deltaMs - b.deltaMs);
    });

    // If single incoming row: unique match only if exactly 1 candidate (or strict non-tie unique closest? Prompt rule: ties or ambiguity -> ambiguous).
    if (groupRows.length === 1) {
      const edges = rowMatches[0];
      if (edges.length === 0) {
        decisionsByRef.set(groupRows[0].external_ref, { action: "insert", row: groupRows[0] });
      } else if (edges.length === 1) {
        decisionsByRef.set(groupRows[0].external_ref, {
          action: "link",
          row: groupRows[0],
          targetTransactionId: edges[0].cand.id,
          deltaMs: edges[0].deltaMs,
        });
      } else {
        decisionsByRef.set(groupRows[0].external_ref, {
          action: "ambiguous",
          row: groupRows[0],
          candidateIds: edges.map((e) => e.cand.id),
          reason: "multiple_sms_candidates_within_window",
        });
      }
      continue;
    }

    // Multiple incoming rows of the same amount/direction in overlapping windows:
    // Perform greedy one-to-one assignment ONLY if counts match and there are no ties.
    const allEdges: Array<{ rowIdx: number; candId: string; deltaMs: number }> = [];
    rowMatches.forEach((edges, rowIdx) => {
      for (const edge of edges) {
        allEdges.push({ rowIdx, candId: edge.cand.id, deltaMs: edge.deltaMs });
      }
    });
    allEdges.sort((a, b) => a.deltaMs - b.deltaMs);

    const rowsInWindow = groupRows.filter((_, idx) => rowMatches[idx].length > 0);
    const touchedCandIds = new Set(allEdges.map((e) => e.candId));

    // If counts mismatch (e.g., 2 Mobillet rows vs 1 SMS row) -> ambiguous for the competing rows.
    if (rowsInWindow.length !== touchedCandIds.size) {
      groupRows.forEach((row, idx) => {
        if (rowMatches[idx].length === 0) {
          decisionsByRef.set(row.external_ref, { action: "insert", row });
        } else {
          decisionsByRef.set(row.external_ref, {
            action: "ambiguous",
            row,
            candidateIds: rowMatches[idx].map((e) => e.cand.id),
            reason: "competing_rows_within_window",
          });
        }
      });
      continue;
    }

    // Check for equal-delta ties; otherwise assign 1-to-1 by smallest deltaMs.
    const assignedRow = new Set<number>();
    const assignedCand = new Set<string>();
    let tieDetected = false;

    for (let i = 0; i < allEdges.length; i++) {
      const edge = allEdges[i];
      if (assignedRow.has(edge.rowIdx) || assignedCand.has(edge.candId)) continue;
      const next = allEdges[i + 1];
      if (next && next.deltaMs === edge.deltaMs && (next.rowIdx === edge.rowIdx || next.candId === edge.candId)) {
        tieDetected = true;
        break;
      }
      assignedRow.add(edge.rowIdx);
      assignedCand.add(edge.candId);
      decisionsByRef.set(groupRows[edge.rowIdx].external_ref, {
        action: "link",
        row: groupRows[edge.rowIdx],
        targetTransactionId: edge.candId,
        deltaMs: edge.deltaMs,
      });
    }

    if (tieDetected) {
      groupRows.forEach((row, idx) => {
        if (rowMatches[idx].length === 0) {
          decisionsByRef.set(row.external_ref, { action: "insert", row });
        } else {
          decisionsByRef.set(row.external_ref, {
            action: "ambiguous",
            row,
            candidateIds: rowMatches[idx].map((e) => e.cand.id),
            reason: "delta_time_tie",
          });
        }
      });
      continue;
    }

    groupRows.forEach((row, idx) => {
      if (!decisionsByRef.has(row.external_ref)) {
        if (rowMatches[idx].length === 0) {
          decisionsByRef.set(row.external_ref, { action: "insert", row });
        } else {
          decisionsByRef.set(row.external_ref, {
            action: "ambiguous",
            row,
            candidateIds: rowMatches[idx].map((e) => e.cand.id),
            reason: "unassigned_collision",
          });
        }
      }
    });
  }

  const decisions = incoming
    .filter((row) => decisionsByRef.has(row.external_ref))
    .map((row) => decisionsByRef.get(row.external_ref)!);

  const counts = {
    inserted: decisions.filter((d) => d.action === "insert").length,
    linked: decisions.filter((d) => d.action === "link").length,
    skipped: decisions.filter((d) => d.action === "skip").length,
    ambiguous: decisions.filter((d) => d.action === "ambiguous").length,
  };

  return { decisions, counts };
}

export function findMatchingBankImportForSms(
  sms: {
    type: "deposit" | "withdrawal";
    amount: number;
    bank_name: string;
    transaction_time: string;
  },
  existingTransactions: ExistingTransactionCandidate[],
): { matchId: string | null; ambiguous: boolean } {
  const smsTime = Date.parse(sms.transaction_time);
  const candidates = existingTransactions.filter((item) => {
    if (item.deleted_at !== null) return false;
    if (!item.external_ref?.startsWith("mobillet:")) return false;
    if (item.bank_name !== sms.bank_name) return false;
    if (item.type !== sms.type) return false;
    if (Math.round(Number(item.amount)) !== Math.round(sms.amount)) return false;
    const delta = Math.abs(Date.parse(item.transaction_time) - smsTime);
    return Number.isFinite(delta) && delta <= MATCH_WINDOW_MS;
  });

  if (candidates.length === 0) return { matchId: null, ambiguous: false };
  if (candidates.length > 1) return { matchId: null, ambiguous: true };
  return { matchId: candidates[0].id, ambiguous: false };
}
