import { parseUniversalStatementText } from '../../shared/financeEngine';
import { localLedgerStore } from '../services/localLedgerStore';
import type {
  CollectionName,
  FinancialReport,
  Ledger,
  QuickCommerceOrderItem,
  UserProfile,
} from '../types/finance';

export interface LedgerResponse {
  ledger: Ledger;
  report: FinancialReport;
}

export const api = {
  setActiveReportMonth: (month?: string): void => localLedgerStore.setActiveReportMonth(month),

  stampCcGmailSync: async (syncedAt: string, scannedCount: number): Promise<LedgerResponse> =>
    localLedgerStore.stampCcGmailSync(syncedAt, scannedCount),

  getLedger: async (month?: string): Promise<LedgerResponse> =>
    localLedgerStore.getLedger(month),

  replaceLedger: async (
    ledger: Ledger,
    stampUpdated = false,
    snapshotReason?: string
  ): Promise<LedgerResponse> =>
    localLedgerStore.replaceLedger(ledger, stampUpdated, snapshotReason),

  undoLastSnapshot: async (): Promise<LedgerResponse> => localLedgerStore.undoLastSnapshot(),

  updateProfile: async (profile: Partial<UserProfile>): Promise<LedgerResponse> =>
    localLedgerStore.updateProfile(profile),

  addItem: async <T extends object>(collection: CollectionName, item: T) =>
    localLedgerStore.addItem(collection, item),

  updateItem: async <T extends object>(collection: CollectionName, id: string, patch: Partial<T>) =>
    localLedgerStore.updateItem(collection, id, patch),

  deleteItem: async (collection: CollectionName, id: string): Promise<LedgerResponse> =>
    localLedgerStore.deleteItem(collection, id),

  parseQuickCommerce: async (text: string) => localLedgerStore.parseQuickCommerce(text),

  parseUniversalStatement: async (text: string) => ({
    items: parseUniversalStatementText(text),
  }),

  bulkAddQuickCommerce: async (
    items: Array<Omit<QuickCommerceOrderItem, 'id'>>
  ): Promise<LedgerResponse> => localLedgerStore.bulkAddQuickCommerce(items),

  bulkImportGmailResults: async (payload: {
    uniqueQuickCommerce: Array<Record<string, unknown>>;
    uniqueOtherExpenses: Array<Record<string, unknown>>;
    syncedAt: string;
    totalMatched: number;
    source?: 'gmail' | 'sms' | 'combined';
    smsTotalMatched?: number;
  }): Promise<LedgerResponse> => localLedgerStore.bulkImportGmailResults(payload),

  resetLedger: async (mode: 'sample' | 'empty'): Promise<LedgerResponse> =>
    localLedgerStore.resetLedger(mode),

  importLedger: async (ledger: Ledger): Promise<LedgerResponse> =>
    localLedgerStore.importLedger(ledger),
};
