import { computeFinancialReport, parseQuickCommerceText } from '../../shared/financeEngine';
import { createEmptyLedger, createSampleLedger } from '../../shared/sampleData';
import { getCachedMetalRates } from './metalPriceSync';
import type {
  CollectionName,
  FinancialReport,
  Ledger,
  QuickCommerceOrderItem,
  UserProfile,
} from '../types/finance';

const LEDGER_STORAGE_KEY = 'arthaledger_ledger_v1';
const SNAPSHOT_STORAGE_KEY = 'arthaledger_undo_snapshot_v1';
let activeReportMonth: string | undefined;

function uid(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

export function saveUndoSnapshot(reason: string, ledger: Ledger): void {
  try {
    localStorage.setItem(
      SNAPSHOT_STORAGE_KEY,
      JSON.stringify({
        reason,
        savedAt: new Date().toISOString(),
        ledger,
      })
    );
  } catch {
    // ignore quota issues
  }
}

export function getUndoSnapshotInfo(): { reason: string; savedAt: string } | null {
  try {
    const raw = localStorage.getItem(SNAPSHOT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.ledger ? { reason: parsed.reason, savedAt: parsed.savedAt } : null;
  } catch {
    return null;
  }
}

export function readLocalLedger(): Ledger {
  try {
    const raw = localStorage.getItem(LEDGER_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Ledger;
      if (parsed && parsed.profile) {
        return {
          ...parsed,
          savedCreditCards: parsed.savedCreditCards || [],
          chitFunds: parsed.chitFunds || [],
          goals: parsed.goals || [],
          otherExpenses: parsed.otherExpenses || [],
          friendTransactions: parsed.friendTransactions || [],
        };
      }
    }
  } catch {
    // fallback to sample
  }
  const initial = createSampleLedger() as Ledger;
  writeLocalLedger(initial, false);
  return initial;
}

export function writeLocalLedger(ledger: Ledger, stampUpdated = true): Ledger {
  const next: Ledger = {
    ...ledger,
    meta: {
      ...(ledger.meta || {}),
      updatedAt: stampUpdated
        ? new Date().toISOString()
        : ledger.meta?.updatedAt || new Date().toISOString(),
    },
  };
  localStorage.setItem(LEDGER_STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function buildResponse(
  ledger: Ledger,
  month?: string
): { ledger: Ledger; report: FinancialReport } {
  const effectiveMonth = month !== undefined ? month : activeReportMonth;
  return {
    ledger,
    report: computeFinancialReport(ledger, {
      month: effectiveMonth,
      metalRates: getCachedMetalRates(),
    }),
  };
}

export const localLedgerStore = {
  setActiveReportMonth(month?: string) {
    activeReportMonth = month || undefined;
  },

  getLedger(month?: string) {
    if (month !== undefined) activeReportMonth = month || undefined;
    const ledger = readLocalLedger();
    return buildResponse(ledger, month);
  },

  stampCcGmailSync(syncedAt: string, scannedCount: number) {
    const current = readLocalLedger();
    const saved = writeLocalLedger({
      ...current,
      meta: {
        ...(current.meta || {}),
        isSampleData: false,
        ccGmailLastSyncedAt: syncedAt,
        ccGmailScannedCount: scannedCount,
      },
    });
    return buildResponse(saved);
  },

  replaceLedger(nextLedger: Ledger, stampUpdated = false, snapshotReason?: string) {
    if (snapshotReason) {
      saveUndoSnapshot(snapshotReason, readLocalLedger());
    }
    const saved = writeLocalLedger(nextLedger, stampUpdated);
    return buildResponse(saved);
  },

  undoLastSnapshot() {
    const raw = localStorage.getItem(SNAPSHOT_STORAGE_KEY);
    if (!raw) {
      throw new Error('No undo snapshot available');
    }
    const parsed = JSON.parse(raw) as { ledger: Ledger };
    localStorage.removeItem(SNAPSHOT_STORAGE_KEY);
    const saved = writeLocalLedger(parsed.ledger, true);
    return buildResponse(saved);
  },

  updateProfile(patch: Partial<UserProfile>) {
    const current = readLocalLedger();
    const saved = writeLocalLedger({
      ...current,
      meta: { ...(current.meta || {}), isSampleData: false },
      profile: { ...current.profile, ...patch },
    });
    return buildResponse(saved);
  },

  addItem<T extends object>(collection: CollectionName, item: T) {
    const current = readLocalLedger();
    const now = new Date().toISOString();
    const list = (current[collection] || []) as unknown as Array<
      T & { id: string; updatedAt?: string }
    >;
    const newItem = {
      ...item,
      id: (item as { id?: string }).id || uid(collection.slice(0, 4)),
      updatedAt: now,
    };
    const saved = writeLocalLedger({
      ...current,
      meta: { ...(current.meta || {}), isSampleData: false },
      [collection]: [newItem, ...list],
    });
    return { ...buildResponse(saved), item: newItem };
  },

  updateItem<T extends object>(collection: CollectionName, id: string, patch: Partial<T>) {
    const current = readLocalLedger();
    const now = new Date().toISOString();
    const list = [
      ...((current[collection] || []) as unknown as Array<T & { id: string; updatedAt?: string }>),
    ];
    const idx = list.findIndex((x) => x.id === id);
    if (idx === -1) {
      throw new Error('Item not found');
    }
    const updated = { ...list[idx], ...patch, id, updatedAt: now };
    list[idx] = updated;
    const saved = writeLocalLedger({
      ...current,
      meta: { ...(current.meta || {}), isSampleData: false },
      [collection]: list,
    });
    return { ...buildResponse(saved), item: updated };
  },

  deleteItem(collection: CollectionName, id: string) {
    const current = readLocalLedger();
    const now = new Date().toISOString();
    const list = (current[collection] || []) as Array<{ id: string; deletedAt?: string; updatedAt?: string }>;
    // Keep soft-delete tombstone for 30 days so Drive merge removes it across devices too
    const nextList = list.map((x) =>
      x.id === id ? { ...x, deletedAt: now, updatedAt: now } : x
    );
    const saved = writeLocalLedger({
      ...current,
      meta: { ...(current.meta || {}), isSampleData: false },
      [collection]: nextList,
    });
    return buildResponse(saved);
  },

  parseQuickCommerce(text: string) {
    return { items: parseQuickCommerceText(text) };
  },

  bulkAddQuickCommerce(items: Array<Omit<QuickCommerceOrderItem, 'id'>>) {
    const current = readLocalLedger();
    const now = new Date().toISOString();
    const created: QuickCommerceOrderItem[] = items.map((item) => ({
      id: uid('qc'),
      platform: item.platform || 'Swiggy Food',
      title: item.title || 'Order',
      category: item.category || 'Meals / Restaurant',
      amount: Number(item.amount) || 0,
      feesAndTip: Number(item.feesAndTip) || 0,
      date: item.date || new Date().toISOString().slice(0, 10),
      isLateNight: Boolean(item.isLateNight),
      sourceMessageId: item.sourceMessageId,
      orderRef: item.orderRef,
      updatedAt: now,
    }));
    const saved = writeLocalLedger({
      ...current,
      meta: { ...(current.meta || {}), isSampleData: false },
      quickCommerceOrders: [...created, ...current.quickCommerceOrders],
    });
    return buildResponse(saved);
  },

  bulkImportGmailResults(payload: {
    uniqueQuickCommerce: Array<Record<string, unknown>>;
    uniqueOtherExpenses: Array<Record<string, unknown>>;
    syncedAt: string;
    totalMatched: number;
    source?: 'gmail' | 'sms' | 'combined';
    smsTotalMatched?: number;
  }) {
    const current = readLocalLedger();
    saveUndoSnapshot(
      payload.source === 'sms'
        ? 'Before Mobile SMS Import'
        : payload.source === 'combined'
        ? 'Before Gmail + SMS Import'
        : 'Before Gmail Inbox Import',
      current
    );
    const now = new Date().toISOString();

    const newQc = payload.uniqueQuickCommerce.map((item) => ({
      ...item,
      id: uid('qc'),
      updatedAt: now,
    })) as QuickCommerceOrderItem[];

    const newExp = payload.uniqueOtherExpenses.map((item) => ({
      ...item,
      id: uid('exp'),
      updatedAt: now,
    })) as NonNullable<Ledger['otherExpenses']>;

    const nextMeta = {
      ...(current.meta || {}),
      isSampleData: false,
    };
    if (payload.source !== 'sms') {
      nextMeta.gmailLastSyncedAt = payload.syncedAt;
      nextMeta.gmailScannedCount = payload.totalMatched;
    }
    if (payload.source === 'sms' || payload.source === 'combined') {
      nextMeta.smsLastSyncedAt = payload.syncedAt;
      nextMeta.smsScannedCount = payload.smsTotalMatched ?? payload.totalMatched;
    }

    const saved = writeLocalLedger({
      ...current,
      meta: nextMeta,
      quickCommerceOrders: [...newQc, ...(current.quickCommerceOrders || [])],
      otherExpenses: [...newExp, ...(current.otherExpenses || [])],
    });
    return buildResponse(saved);
  },

  resetLedger(mode: 'sample' | 'empty') {
    saveUndoSnapshot(`Before ${mode === 'empty' ? 'Start Fresh' : 'Load Sample'}`, readLocalLedger());
    const next = (mode === 'empty' ? createEmptyLedger() : createSampleLedger()) as Ledger;
    const saved = writeLocalLedger(next, mode === 'empty');
    return buildResponse(saved);
  },

  importLedger(payload: Ledger) {
    if (!payload || typeof payload !== 'object' || !payload.profile) {
      throw new Error('Invalid ledger JSON payload');
    }
    saveUndoSnapshot('Before JSON Import', readLocalLedger());
    const base = createEmptyLedger() as Ledger;
    const merged: Ledger = {
      ...base,
      ...payload,
      meta: { isSampleData: false, updatedAt: new Date().toISOString() },
    };
    const saved = writeLocalLedger(merged);
    return buildResponse(saved);
  },
};
