import { computeFinancialReport, parseQuickCommerceText } from '../../shared/financeEngine';
import { createEmptyLedger, createSampleLedger } from '../../shared/sampleData';
import type {
  CollectionName,
  FinancialReport,
  Ledger,
  QuickCommerceOrderItem,
  UserProfile,
} from '../types/finance';

const LEDGER_STORAGE_KEY = 'arthaledger_ledger_v1';

function uid(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

export function readLocalLedger(): Ledger {
  try {
    const raw = localStorage.getItem(LEDGER_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Ledger;
      if (parsed && parsed.profile) {
        return {
          ...parsed,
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

export function buildResponse(ledger: Ledger, month?: string): { ledger: Ledger; report: FinancialReport } {
  return {
    ledger,
    report: computeFinancialReport(ledger, { month }),
  };
}

export const localLedgerStore = {
  getLedger(month?: string) {
    const ledger = readLocalLedger();
    return buildResponse(ledger, month);
  },

  replaceLedger(nextLedger: Ledger, stampUpdated = false) {
    const saved = writeLocalLedger(nextLedger, stampUpdated);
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
    const list = (current[collection] || []) as unknown as Array<T & { id: string }>;
    const newItem = {
      ...item,
      id: (item as { id?: string }).id || uid(collection.slice(0, 4)),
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
    const list = [...((current[collection] || []) as unknown as Array<T & { id: string }>)];
    const idx = list.findIndex((x) => x.id === id);
    if (idx === -1) {
      throw new Error('Item not found');
    }
    const updated = { ...list[idx], ...patch, id };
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
    const list = (current[collection] || []) as Array<{ id: string }>;
    const filtered = list.filter((x) => x.id !== id);
    const saved = writeLocalLedger({
      ...current,
      meta: { ...(current.meta || {}), isSampleData: false },
      [collection]: filtered,
    });
    return buildResponse(saved);
  },

  parseQuickCommerce(text: string) {
    return { items: parseQuickCommerceText(text) };
  },

  bulkAddQuickCommerce(items: Array<Omit<QuickCommerceOrderItem, 'id'>>) {
    const current = readLocalLedger();
    const created: QuickCommerceOrderItem[] = items.map((item) => ({
      id: uid('qc'),
      platform: item.platform || 'Swiggy Food',
      title: item.title || 'Order',
      category: item.category || 'Meals / Restaurant',
      amount: Number(item.amount) || 0,
      feesAndTip: Number(item.feesAndTip) || 0,
      date: item.date || new Date().toISOString().slice(0, 10),
      isLateNight: Boolean(item.isLateNight),
    }));
    const saved = writeLocalLedger({
      ...current,
      meta: { ...(current.meta || {}), isSampleData: false },
      quickCommerceOrders: [...created, ...current.quickCommerceOrders],
    });
    return buildResponse(saved);
  },

  resetLedger(mode: 'sample' | 'empty') {
    const next = (mode === 'empty' ? createEmptyLedger() : createSampleLedger()) as Ledger;
    const saved = writeLocalLedger(next, mode === 'empty');
    return buildResponse(saved);
  },

  importLedger(payload: Ledger) {
    if (!payload || typeof payload !== 'object' || !payload.profile) {
      throw new Error('Invalid ledger JSON payload');
    }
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
