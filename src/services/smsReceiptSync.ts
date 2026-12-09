import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  deduplicateImportedTransactions,
  parseSmsTransactionMessage,
  type ParsedImportCandidate,
} from '../../shared/financeEngine';
import type { Ledger } from '../types/finance';
import { collectGmailReceiptCandidates, type GmailSyncProgress } from './gmailReceiptSync';

export interface NativeSmsMessage {
  id: string;
  address: string;
  body: string;
  dateMs: number;
}

interface SmsReaderPluginInterface {
  getSmsMessages(options?: {
    limit?: number;
    afterTimestamp?: number;
  }): Promise<{ messages: NativeSmsMessage[] }>;
}

const SmsReader = registerPlugin<SmsReaderPluginInterface>('SmsReader');

export interface SmsSyncResult {
  uniqueQuickCommerce: Array<Record<string, unknown>>;
  uniqueOtherExpenses: Array<Record<string, unknown>>;
  skippedDuplicates: number;
  scannedSms: number;
  matchedSms: number;
  syncedAt: string;
}

export function isNativeAndroidSmsSupported(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function collectAndroidSmsCandidates(
  existingLedger: Ledger,
  options: { mode?: 'full' | 'recent'; limit?: number } = {}
): Promise<{
  candidates: ParsedImportCandidate[];
  scannedSms: number;
  alreadyKnownCount: number;
}> {
  if (!isNativeAndroidSmsSupported()) {
    throw new Error(
      'Direct SMS inbox access is available inside the Semmai Android APK. On PC web, paste your bank/UPI SMS text below instead.'
    );
  }

  let afterTimestamp: number | undefined;
  if (options.mode === 'recent' && existingLedger.meta?.smsLastSyncedAt) {
    const parsedMs = Date.parse(existingLedger.meta.smsLastSyncedAt);
    if (!Number.isNaN(parsedMs)) {
      afterTimestamp = Math.max(0, parsedMs - 86400 * 1000);
    }
  }

  const res = await SmsReader.getSmsMessages({
    limit: options.limit || 4000,
    afterTimestamp,
  });

  const messages = Array.isArray(res?.messages) ? res.messages : [];
  const knownMsgIds = new Set<string>();
  for (const q of existingLedger.quickCommerceOrders || []) {
    if (q.sourceMessageId) knownMsgIds.add(q.sourceMessageId);
  }
  for (const e of existingLedger.otherExpenses || []) {
    if (e.sourceMessageId) knownMsgIds.add(e.sourceMessageId);
  }

  const candidates: ParsedImportCandidate[] = [];
  let alreadyKnownCount = 0;

  for (const sms of messages) {
    const msgId = `sms_${sms.id}`;
    if (knownMsgIds.has(msgId)) {
      alreadyKnownCount += 1;
      continue;
    }
    const parsed = parseSmsTransactionMessage({
      id: msgId,
      address: sms.address,
      body: sms.body,
      dateMs: sms.dateMs,
    });
    if (parsed) {
      candidates.push(parsed);
    }
  }

  return {
    candidates,
    scannedSms: messages.length,
    alreadyKnownCount,
  };
}

export async function syncAndroidSmsReceipts(
  existingLedger: Ledger,
  options: { mode?: 'full' | 'recent'; limit?: number } = {}
): Promise<SmsSyncResult> {
  const { candidates, scannedSms, alreadyKnownCount } = await collectAndroidSmsCandidates(
    existingLedger,
    options
  );
  const deduped = deduplicateImportedTransactions(candidates, existingLedger);

  return {
    ...deduped,
    skippedDuplicates: deduped.skippedDuplicates + alreadyKnownCount,
    scannedSms,
    matchedSms: candidates.length + alreadyKnownCount,
    syncedAt: new Date().toISOString(),
  };
}

export function parseAndDedupPastedSmsText(rawText: string, existingLedger: Ledger): SmsSyncResult {
  const blocks = String(rawText || '')
    .split(/\r?\n\s*\r?\n|\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const candidates: ParsedImportCandidate[] = [];
  blocks.forEach((body, idx) => {
    // Simple deterministic hash so pasting the same SMS block twice produces the same ID
    let hash = 0;
    for (let i = 0; i < body.length; i += 1) {
      hash = (hash * 31 + body.charCodeAt(i)) | 0;
    }
    const dateMatch = body.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
    const parsed = parseSmsTransactionMessage({
      id: `sms_paste_${Math.abs(hash)}_${idx}`,
      address: 'SMS',
      body,
      dateIso: dateMatch ? dateMatch[1] : new Date().toISOString().slice(0, 10),
    });
    if (parsed) candidates.push(parsed);
  });

  const deduped = deduplicateImportedTransactions(candidates, existingLedger);
  return {
    ...deduped,
    scannedSms: blocks.length,
    matchedSms: candidates.length,
    syncedAt: new Date().toISOString(),
  };
}

export async function syncCombinedGmailAndSmsReceipts(
  existingLedger: Ledger,
  options: {
    mode?: 'full' | 'recent';
    onProgress?: (p: GmailSyncProgress) => void;
  } = {}
) {
  const mode = options.mode || 'full';
  const [gmailRes, smsRes] = await Promise.all([
    collectGmailReceiptCandidates(existingLedger, {
      mode,
      onProgress: options.onProgress,
    }),
    isNativeAndroidSmsSupported()
      ? collectAndroidSmsCandidates(existingLedger, { mode })
      : Promise.resolve({ candidates: [], scannedSms: 0, alreadyKnownCount: 0 }),
  ]);

  const combinedCandidates = [...gmailRes.candidates, ...smsRes.candidates];
  const deduped = deduplicateImportedTransactions(combinedCandidates, existingLedger);

  return {
    ...deduped,
    skippedDuplicates:
      deduped.skippedDuplicates + gmailRes.alreadyKnownCount + smsRes.alreadyKnownCount,
    scannedEmails: gmailRes.scannedEmails,
    totalMatched: gmailRes.totalMatched,
    scannedSms: smsRes.scannedSms,
    matchedSms: smsRes.candidates.length + smsRes.alreadyKnownCount,
    syncedAt: new Date().toISOString(),
  };
}
