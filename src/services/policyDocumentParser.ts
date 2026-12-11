import {
  parseInsurancePolicyText,
  type ParsedInsurancePolicyResult,
} from '../../shared/financeEngine';
import type { LoanItem } from '../types/finance';

function extractTextOperators(chunk: string): string {
  const pieces: string[] = [];
  // Match parenthesized PDF strings before Tj or inside [...] TJ arrays
  const tjMatches = chunk.matchAll(/\(([^()\\]*(?:\\.[^()\\]*)*)\)/g);
  for (const m of tjMatches) {
    const cleaned = m[1]
      .replace(/\\n/g, '\n')
      .replace(/\\r/g, ' ')
      .replace(/\\t/g, ' ')
      .replace(/\\\(/g, '(')
      .replace(/\\\)/g, ')')
      .replace(/\\\\/g, '\\')
      .replace(/[^\x20-\x7E\n₹]/g, ' ');
    if (cleaned.trim()) pieces.push(cleaned);
  }
  return pieces.join(' ');
}

async function tryInflateStream(bytes: Uint8Array): Promise<string> {
  if (typeof DecompressionStream === 'undefined') return '';
  for (const format of ['deflate', 'deflate-raw'] as const) {
    try {
      const ds = new DecompressionStream(format);
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const stream = new Blob([copy.buffer]).stream().pipeThrough(ds);
      const decompressed = await new Response(stream).arrayBuffer();
      return new TextDecoder('latin1').decode(decompressed);
    } catch {
      // try next format
    }
  }
  return '';
}

export async function extractTextFromPdfFile(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const rawLatin1 = new TextDecoder('latin1').decode(buf);
  const outChunks: string[] = [];

  // Extract from raw uncompressed text operators first
  outChunks.push(extractTextOperators(rawLatin1));

  // Scan stream ... endstream blocks and decompress FlateDecode payloads
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match: RegExpExecArray | null;
  let checkedStreams = 0;
  while ((match = streamRegex.exec(rawLatin1)) !== null && checkedStreams < 120) {
    checkedStreams += 1;
    const rawBody = match[1];
    if (!rawBody || rawBody.length > 1_500_000) continue;
    const bytes = new Uint8Array(rawBody.length);
    for (let i = 0; i < rawBody.length; i += 1) {
      bytes[i] = rawBody.charCodeAt(i) & 0xff;
    }
    const inflated = await tryInflateStream(bytes);
    if (inflated && /\((?:[^()\\]|\\.)+\)/.test(inflated)) {
      const extracted = extractTextOperators(inflated);
      if (extracted.trim()) outChunks.push(extracted);
    }
  }

  return outChunks.join('\n').replace(/\s{2,}/g, ' ').trim();
}

export async function extractTextFromImageFile(file: File): Promise<string> {
  const win = window as unknown as {
    TextDetector?: new () => { detect: (img: ImageBitmap) => Promise<Array<{ rawValue: string }>> };
  };
  if (typeof win.TextDetector === 'function' && typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      const detector = new win.TextDetector();
      const blocks = await detector.detect(bitmap);
      bitmap.close?.();
      return blocks.map((b) => b.rawValue).filter(Boolean).join('\n');
    } catch {
      return '';
    }
  }
  return '';
}

export async function parsePolicyDocumentFile(
  file: File,
  existingLoans: LoanItem[] = []
): Promise<{
  extractedText: string;
  parsed: ParsedInsurancePolicyResult | null;
  needsManualPaste: boolean;
}> {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  const extractedText = isPdf
    ? await extractTextFromPdfFile(file)
    : await extractTextFromImageFile(file);

  if (!extractedText || extractedText.length < 25) {
    return {
      extractedText,
      parsed: null,
      needsManualPaste: true,
    };
  }

  return {
    extractedText,
    parsed: parseInsurancePolicyText(extractedText, existingLoans),
    needsManualPaste: false,
  };
}
