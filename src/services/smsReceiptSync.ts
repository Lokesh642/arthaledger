import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import {
  deduplicateImportedTransactions,
  parseSmsBackupXmlOrText,
} from '../../shared/financeEngine';
import type { Ledger } from '../types/finance';

interface SharedTextPluginInterface {
  consumePendingText(): Promise<{ text: string }>;
  focusKeyboard(): Promise<void>;
  addListener(
    eventName: 'sharedTextReceived',
    listenerFunc: (event: { text: string }) => void
  ): Promise<PluginListenerHandle>;
}

const SharedText = registerPlugin<SharedTextPluginInterface>('SharedText');

export interface SmsSyncResult {
  uniqueQuickCommerce: Array<Record<string, unknown>>;
  uniqueOtherExpenses: Array<Record<string, unknown>>;
  skippedDuplicates: number;
  scannedSms: number;
  matchedSms: number;
  syncedAt: string;
}

export function isAndroidNativeApp(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function parseAndDedupSmsContent(rawContent: string, existingLedger: Ledger): SmsSyncResult {
  const { candidates, scannedCount } = parseSmsBackupXmlOrText(rawContent);
  const deduped = deduplicateImportedTransactions(candidates, existingLedger);
  return {
    ...deduped,
    scannedSms: scannedCount,
    matchedSms: candidates.length,
    syncedAt: new Date().toISOString(),
  };
}

export async function consumePendingSharedSmsText(): Promise<string> {
  if (!isAndroidNativeApp()) return '';
  try {
    const res = await SharedText.consumePendingText();
    return res?.text || '';
  } catch {
    return '';
  }
}

export async function listenForSharedSmsText(
  onText: (text: string) => void
): Promise<PluginListenerHandle | null> {
  if (!isAndroidNativeApp()) return null;
  try {
    return await SharedText.addListener('sharedTextReceived', (event) => {
      if (event?.text) onText(event.text);
    });
  } catch {
    return null;
  }
}

export async function restoreMobileKeyboard(): Promise<void> {
  if (!isAndroidNativeApp()) return;
  try {
    await SharedText.focusKeyboard();
  } catch {
    // ignore
  }
}
