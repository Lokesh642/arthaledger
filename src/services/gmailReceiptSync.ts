import {
  deduplicateCreditCardCandidates,
  deduplicateImportedTransactions,
  parseGmailCreditCardBill,
  parseGmailReceiptMessage,
  type ParsedCreditCardBillCandidate,
  type ParsedImportCandidate,
} from '../../shared/financeEngine';
import type { Ledger } from '../types/finance';
import { connectGoogleDrive, ensureValidAccessToken } from './googleDriveSync';

export interface GmailSyncProgress {
  phase: 'listing' | 'fetching' | 'parsing';
  processed: number;
  total: number;
  importedSoFar: number;
}

export interface GmailSyncResult {
  uniqueQuickCommerce: Array<Record<string, unknown>>;
  uniqueOtherExpenses: Array<Record<string, unknown>>;
  skippedDuplicates: number;
  scannedEmails: number;
  totalMatched: number;
  syncedAt: string;
}

const GMAIL_INBOX_QUERY =
  '-in:trash -in:spam (from:(swiggy OR zomato OR zepto OR amazon OR flipkart OR myntra OR rapido OR ola OR hdfc OR icici OR sbi OR axis OR kotak OR phonepe OR googlepay OR paytm) OR subject:(Swiggy OR Zomato OR Zepto OR Rapido OR Ola OR Amazon OR Flipkart OR Myntra OR UPI OR debited OR "transaction alert" OR spent OR invoice OR receipt OR delivered OR ordered))';

function decodeBase64Url(data: string): string {
  try {
    const normalized = data.replace(/-/g, '+').replace(/_/g, '/');
    const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
    const bin = atob(normalized + pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      bytes[i] = bin.charCodeAt(i);
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return '';
  }
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&#8377;|&\#x20B9;/gi, '₹')
    .replace(/\s+/g, ' ')
    .trim();
}

interface GmailPayloadPart {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailPayloadPart[];
}

function extractBodyText(payload?: GmailPayloadPart): string {
  if (!payload) return '';
  let plain = '';
  let html = '';

  const walk = (part: GmailPayloadPart) => {
    if (part.mimeType === 'text/plain' && part.body?.data) {
      plain += `\n${decodeBase64Url(part.body.data)}`;
    } else if (part.mimeType === 'text/html' && part.body?.data) {
      html += `\n${decodeBase64Url(part.body.data)}`;
    }
    if (Array.isArray(part.parts)) {
      for (const child of part.parts) walk(child);
    }
  };

  walk(payload);
  const cleanPlain = plain.trim();
  const cleanHtml = html.trim() ? stripHtml(html) : '';
  // Combine plain & stripped HTML so invoices whose totals live only in HTML tables are never dropped
  if (cleanPlain && cleanHtml) return `${cleanPlain}\n${cleanHtml}`;
  if (cleanPlain) return cleanPlain;
  if (cleanHtml) return cleanHtml;
  if (payload.body?.data) return stripHtml(decodeBase64Url(payload.body.data));
  return '';
}

async function gmailFetch(url: string, accessToken: string): Promise<Response> {
  let res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 429) {
    await new Promise((r) => setTimeout(r, 1200));
    res = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  }
  return res;
}

export async function collectGmailReceiptCandidates(
  existingLedger: Ledger,
  options: {
    mode?: 'full' | 'recent';
    maxMessages?: number;
    onProgress?: (p: GmailSyncProgress) => void;
  } = {}
): Promise<{
  candidates: ParsedImportCandidate[];
  scannedEmails: number;
  totalMatched: number;
  alreadyKnownCount: number;
}> {
  const mode = options.mode || 'full';
  const maxMessages = options.maxMessages || 4000;
  let auth = await ensureValidAccessToken();

  let query = GMAIL_INBOX_QUERY;
  if (mode === 'recent' && existingLedger.meta?.gmailLastSyncedAt) {
    const epoch = Math.floor(Date.parse(existingLedger.meta.gmailLastSyncedAt) / 1000) - 86400;
    if (epoch > 0) {
      query = `${GMAIL_INBOX_QUERY} after:${epoch}`;
    }
  }

  // 1. Collect all matching Gmail message IDs via nextPageToken pagination
  const messageIds: string[] = [];
  let pageToken: string | undefined;

  do {
    const listUrl = new URL('https://gmail.googleapis.com/gmail/v1/users/me/messages');
    listUrl.searchParams.set('q', query);
    listUrl.searchParams.set('maxResults', '100');
    if (pageToken) listUrl.searchParams.set('pageToken', pageToken);

    let listRes = await gmailFetch(listUrl.toString(), auth.accessToken);
    if (listRes.status === 403 || listRes.status === 401) {
      // Token may lack gmail.readonly scope — prompt consent once
      auth = await connectGoogleDrive(true);
      listRes = await gmailFetch(listUrl.toString(), auth.accessToken);
    }
    if (!listRes.ok) {
      const errText = await listRes.text();
      if (listRes.status === 403) {
        throw new Error(
          'Gmail API access denied. Enable "Gmail API" in your Google Cloud project and add scope .../auth/gmail.readonly.'
        );
      }
      throw new Error(`Gmail list failed (${listRes.status}): ${errText}`);
    }

    const listJson = await listRes.json();
    const msgs = Array.isArray(listJson.messages) ? listJson.messages : [];
    for (const m of msgs) {
      if (m.id) messageIds.push(m.id);
    }
    pageToken = listJson.nextPageToken;
    options.onProgress?.({
      phase: 'listing',
      processed: messageIds.length,
      total: messageIds.length,
      importedSoFar: 0,
    });
  } while (pageToken && messageIds.length < maxMessages);

  // Skip message IDs already processed/imported in the ledger (including deleted tombstones)
  const knownMsgIds = new Set<string>();
  for (const q of existingLedger.quickCommerceOrders || []) {
    if (q.sourceMessageId) knownMsgIds.add(q.sourceMessageId);
  }
  for (const e of existingLedger.otherExpenses || []) {
    if (e.sourceMessageId) knownMsgIds.add(e.sourceMessageId);
  }

  const toFetch = messageIds.filter((id) => !knownMsgIds.has(id));
  const candidates: ParsedImportCandidate[] = [];

  // 2. Fetch & parse in parallel batches of 10
  const BATCH_SIZE = 10;
  for (let i = 0; i < toFetch.length; i += BATCH_SIZE) {
    const slice = toFetch.slice(i, i + BATCH_SIZE);
    const batchResults = await Promise.all(
      slice.map(async (msgId) => {
        const msgUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
          msgId
        )}?format=full`;
        const res = await gmailFetch(msgUrl, auth.accessToken);
        if (!res.ok) return null;
        const msgJson = await res.json();
        const headers: Array<{ name: string; value: string }> = msgJson.payload?.headers || [];
        const getHeader = (name: string) =>
          headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';

        const from = getHeader('From');
        const subject = getHeader('Subject');
        const dateHeader = getHeader('Date');
        const internalMs = Number(msgJson.internalDate);
        const dateObj = !Number.isNaN(internalMs) && internalMs > 0
          ? new Date(internalMs)
          : dateHeader
          ? new Date(dateHeader)
          : new Date();
        const dateIso = !Number.isNaN(dateObj.getTime())
          ? formatLocalIsoDate(dateObj)
          : formatLocalIsoDate(new Date());

        const bodyText = extractBodyText(msgJson.payload) || String(msgJson.snippet || '');
        return parseGmailReceiptMessage({
          id: msgId,
          from,
          subject,
          bodyText,
          dateIso,
        });
      })
    );

    for (const parsed of batchResults) {
      if (parsed) candidates.push(parsed);
    }

    options.onProgress?.({
      phase: 'fetching',
      processed: Math.min(i + BATCH_SIZE, toFetch.length),
      total: toFetch.length,
      importedSoFar: candidates.length,
    });
  }

  return {
    candidates,
    scannedEmails: toFetch.length,
    totalMatched: messageIds.length,
    alreadyKnownCount: messageIds.length - toFetch.length,
  };
}

function formatLocalIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export async function syncGmailInboxReceipts(
  existingLedger: Ledger,
  options: {
    mode?: 'full' | 'recent';
    maxMessages?: number;
    onProgress?: (p: GmailSyncProgress) => void;
  } = {}
): Promise<GmailSyncResult> {
  const { candidates, scannedEmails, totalMatched, alreadyKnownCount } =
    await collectGmailReceiptCandidates(existingLedger, options);

  options.onProgress?.({
    phase: 'parsing',
    processed: scannedEmails,
    total: scannedEmails,
    importedSoFar: candidates.length,
  });

  const deduped = deduplicateImportedTransactions(candidates, existingLedger);
  return {
    ...deduped,
    skippedDuplicates: deduped.skippedDuplicates + alreadyKnownCount,
    scannedEmails,
    totalMatched,
    syncedAt: new Date().toISOString(),
  };
}

export interface CcScanResult {
  candidates: ParsedCreditCardBillCandidate[];
  mode: 'full' | 'recent';
  isHistoricalInitialSync: boolean;
  scannedEmails: number;
  syncedAt: string;
}

export async function scanGmailCreditCardStatements(
  existingLedger: Ledger,
  options: { mode?: 'auto' | 'full' | 'recent'; maxMessages?: number } | number = {}
): Promise<CcScanResult> {
  const opts = typeof options === 'number' ? { maxMessages: options } : options;
  const hasPrevSync = Boolean(existingLedger.meta?.ccGmailLastSyncedAt);
  const mode: 'full' | 'recent' =
    opts.mode && opts.mode !== 'auto' ? opts.mode : hasPrevSync ? 'recent' : 'full';
  const isHistoricalInitialSync = mode === 'full';
  const maxMessages = opts.maxMessages || (mode === 'full' ? 350 : 120);

  let auth = await ensureValidAccessToken();
  const savedCards = (existingLedger.savedCreditCards || []).filter((c) => !c.deletedAt);
  const last4Terms = savedCards
    .map((c) => String(c.last4 || '').trim())
    .filter((d) => /^\d{4}$/.test(d));

  const baseFilter =
    last4Terms.length > 0
      ? `((from:cred.club (payment OR bill OR statement OR confirmation)) OR subject:(statement OR "e-statement" OR "estatement" OR "amount due" OR "minimum due" OR "card bill" OR "credit card bill" OR "bill payment") OR ((${last4Terms.join(
          ' OR '
        )}) ("amount due" OR "total due" OR "statement" OR "cred" OR "bill payment")))`
      : `(from:cred.club (payment OR bill OR statement OR confirmation) OR subject:(statement OR "e-statement" OR "estatement" OR "amount due" OR "minimum due" OR "card bill" OR "credit card bill" OR "bill payment"))`;

  let query = `-in:trash -in:spam ${baseFilter} -subject:(OTP OR "transaction alert")`;
  if (mode === 'recent' && existingLedger.meta?.ccGmailLastSyncedAt) {
    const epoch = Math.floor(Date.parse(existingLedger.meta.ccGmailLastSyncedAt) / 1000) - 86400;
    if (epoch > 0) {
      query = `${query} after:${epoch}`;
    }
  }

  const messageIds: string[] = [];
  let pageToken: string | undefined;
  do {
    const listUrl = new URL('https://gmail.googleapis.com/gmail/v1/users/me/messages');
    listUrl.searchParams.set('q', query);
    listUrl.searchParams.set('maxResults', '100');
    if (pageToken) listUrl.searchParams.set('pageToken', pageToken);

    let listRes = await gmailFetch(listUrl.toString(), auth.accessToken);
    if (listRes.status === 403 || listRes.status === 401) {
      auth = await connectGoogleDrive(true);
      listRes = await gmailFetch(listUrl.toString(), auth.accessToken);
    }
    if (!listRes.ok) {
      const errText = await listRes.text();
      throw new Error(`Gmail card statement search failed (${listRes.status}): ${errText}`);
    }

    const listJson = await listRes.json();
    const msgs = Array.isArray(listJson.messages) ? listJson.messages : [];
    for (const m of msgs) {
      if (m.id) messageIds.push(m.id);
    }
    pageToken = listJson.nextPageToken;
  } while (pageToken && messageIds.length < maxMessages);

  const knownBillIds = new Set(
    (existingLedger.creditCardBills || [])
      .map((b) => b.sourceMessageId)
      .filter((x): x is string => Boolean(x))
  );

  const toFetch = messageIds.filter((id) => !knownBillIds.has(id));

  const results: ParsedCreditCardBillCandidate[] = [];
  const BATCH_SIZE = 10;
  for (let i = 0; i < toFetch.length; i += BATCH_SIZE) {
    const slice = toFetch.slice(i, i + BATCH_SIZE);
    const parsedBatch = await Promise.all(
      slice.map(async (msgId: string) => {
        const res = await gmailFetch(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(msgId)}?format=full`,
          auth.accessToken
        );
        if (!res.ok) return null;
        const msgJson = await res.json();
        const headers: Array<{ name: string; value: string }> = msgJson.payload?.headers || [];
        const getHeader = (name: string) =>
          headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';

        const internalMs = Number(msgJson.internalDate);
        const dateObj =
          !Number.isNaN(internalMs) && internalMs > 0
            ? new Date(internalMs)
            : getHeader('Date')
            ? new Date(getHeader('Date'))
            : new Date();
        const dateIso = !Number.isNaN(dateObj.getTime())
          ? formatLocalIsoDate(dateObj)
          : formatLocalIsoDate(new Date());

        const bodyText = extractBodyText(msgJson.payload) || String(msgJson.snippet || '');
        return parseGmailCreditCardBill(
          {
            id: msgId,
            from: getHeader('From'),
            subject: getHeader('Subject'),
            bodyText,
            dateIso,
          },
          savedCards
        );
      })
    );
    for (const c of parsedBatch) {
      if (c) results.push(c);
    }
  }

  const deduped = deduplicateCreditCardCandidates(results, existingLedger.creditCardBills || []).map(
    (c) => ({
      ...c,
      // Historical scan marks all discovered past bills Paid; going forward marks Unpaid for manual checkoff
      isPaid: isHistoricalInitialSync ? true : false,
    })
  );

  deduped.sort(
    (a, b) =>
      Number(b.statementAmount > 0) - Number(a.statementAmount > 0) ||
      Number(Boolean(b.matchedSavedCardId)) - Number(Boolean(a.matchedSavedCardId)) ||
      String(b.billingMonth || '').localeCompare(String(a.billingMonth || ''))
  );

  return {
    candidates: deduped,
    mode,
    isHistoricalInitialSync,
    scannedEmails: toFetch.length,
    syncedAt: new Date().toISOString(),
  };
}
