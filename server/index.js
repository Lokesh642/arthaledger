import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { createEmptyLedger, createSampleLedger } from './sampleData.js';
import { computeFinancialReport, parseQuickCommerceText } from '../shared/financeEngine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const DATA_FILE = path.join(DATA_DIR, 'ledger.json');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

const VALID_COLLECTIONS = new Set([
  'loans',
  'productEmis',
  'creditCardBills',
  'rents',
  'premiums',
  'savingsAccounts',
  'investments',
  'quickCommerceOrders',
  'otherExpenses',
  'friendTransactions',
]);

async function ensureDataFile(dataFile = DATA_FILE) {
  await fs.mkdir(path.dirname(dataFile), { recursive: true });
  try {
    await fs.access(dataFile);
  } catch {
    const initial = createSampleLedger();
    await writeLedger(initial, dataFile);
  }
}

async function readLedger(dataFile = DATA_FILE) {
  await ensureDataFile(dataFile);
  const raw = await fs.readFile(dataFile, 'utf8');
  return JSON.parse(raw);
}

async function writeLedger(ledger, dataFile = DATA_FILE) {
  await fs.mkdir(path.dirname(dataFile), { recursive: true });
  ledger.meta = {
    ...(ledger.meta || {}),
    updatedAt: new Date().toISOString(),
  };
  const tmpFile = `${dataFile}.tmp`;
  await fs.writeFile(tmpFile, JSON.stringify(ledger, null, 2), 'utf8');
  await fs.rename(tmpFile, dataFile);
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  if (!text) return {};
  return JSON.parse(text);
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

async function serveStatic(reqPath, res) {
  const cleanPath = reqPath === '/' ? '/index.html' : reqPath.split('?')[0];
  const target = path.normalize(path.join(DIST_DIR, cleanPath));
  if (!target.startsWith(DIST_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  try {
    const stat = await fs.stat(target);
    if (stat.isFile()) {
      const ext = path.extname(target);
      const data = await fs.readFile(target);
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      res.end(data);
      return;
    }
  } catch {
    // Fallback to SPA index.html if built
  }

  try {
    const indexData = await fs.readFile(path.join(DIST_DIR, 'index.html'));
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(indexData);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Frontend not built yet. Run "npm run build" or use Vite dev server on port 5173.');
  }
}

export function createAppServer(options = {}) {
  const dataFile = options.dataFile || DATA_FILE;

  return http.createServer(async (req, res) => {
    // CORS for dev convenience
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url || '/', 'http://localhost');
    const pathname = url.pathname;

    try {
      if (pathname === '/api/health' && req.method === 'GET') {
        return sendJson(res, 200, { ok: true, time: new Date().toISOString() });
      }

      if (pathname === '/api/ledger' && req.method === 'GET') {
        const ledger = await readLedger(dataFile);
        const month = url.searchParams.get('month') || undefined;
        const report = computeFinancialReport(ledger, { month });
        return sendJson(res, 200, { ledger, report });
      }

      if (pathname === '/api/profile' && req.method === 'PUT') {
        const body = await readBody(req);
        const ledger = await readLedger(dataFile);
        ledger.profile = {
          ...ledger.profile,
          ...body,
        };
        ledger.meta = { ...(ledger.meta || {}), isSampleData: false };
        await writeLedger(ledger, dataFile);
        const report = computeFinancialReport(ledger);
        return sendJson(res, 200, { ledger, report });
      }

      if (pathname === '/api/ledger/reset' && req.method === 'POST') {
        const body = await readBody(req);
        const nextLedger = body.mode === 'empty' ? createEmptyLedger() : createSampleLedger();
        await writeLedger(nextLedger, dataFile);
        const report = computeFinancialReport(nextLedger);
        return sendJson(res, 200, { ledger: nextLedger, report });
      }

      if (pathname === '/api/ledger/import' && req.method === 'POST') {
        const body = await readBody(req);
        if (!body || typeof body !== 'object' || !body.profile) {
          return sendJson(res, 400, { error: 'Invalid ledger JSON payload' });
        }
        const empty = createEmptyLedger();
        const imported = {
          ...empty,
          ...body,
          meta: { isSampleData: false, updatedAt: new Date().toISOString() },
        };
        await writeLedger(imported, dataFile);
        const report = computeFinancialReport(imported);
        return sendJson(res, 200, { ledger: imported, report });
      }

      if (pathname === '/api/quick-commerce/parse' && req.method === 'POST') {
        const body = await readBody(req);
        const items = parseQuickCommerceText(body.text || '');
        return sendJson(res, 200, { items });
      }

      if (pathname === '/api/quick-commerce/bulk' && req.method === 'POST') {
        const body = await readBody(req);
        const items = Array.isArray(body.items) ? body.items : [];
        const ledger = await readLedger(dataFile);
        const created = items.map((item) => ({
          id: `qc-${randomUUID().slice(0, 8)}`,
          platform: item.platform || 'Swiggy Food',
          title: item.title || 'Order',
          category: item.category || 'Meals / Restaurant',
          amount: Number(item.amount) || 0,
          feesAndTip: Number(item.feesAndTip) || 0,
          date: item.date || new Date().toISOString().slice(0, 10),
          isLateNight: Boolean(item.isLateNight),
        }));
        ledger.quickCommerceOrders.unshift(...created);
        ledger.meta = { ...(ledger.meta || {}), isSampleData: false };
        await writeLedger(ledger, dataFile);
        const report = computeFinancialReport(ledger);
        return sendJson(res, 201, { created, ledger, report });
      }

      // Collection CRUD: /api/items/:collection or /api/items/:collection/:id
      const itemMatch = pathname.match(/^\/api\/items\/([a-zA-Z]+)(?:\/([^/]+))?$/);
      if (itemMatch) {
        const [, collection, itemId] = itemMatch;
        if (!VALID_COLLECTIONS.has(collection)) {
          return sendJson(res, 400, { error: `Unknown collection: ${collection}` });
        }

        const ledger = await readLedger(dataFile);
        const list = ledger[collection] || [];

        if (req.method === 'POST' && !itemId) {
          const body = await readBody(req);
          const newItem = {
            ...body,
            id: body.id || `${collection.slice(0, 4)}-${randomUUID().slice(0, 8)}`,
          };
          ledger[collection] = [newItem, ...list];
          ledger.meta = { ...(ledger.meta || {}), isSampleData: false };
          await writeLedger(ledger, dataFile);
          const report = computeFinancialReport(ledger);
          return sendJson(res, 201, { item: newItem, ledger, report });
        }

        if ((req.method === 'PUT' || req.method === 'PATCH') && itemId) {
          const body = await readBody(req);
          const idx = list.findIndex((x) => x.id === itemId);
          if (idx === -1) {
            return sendJson(res, 404, { error: 'Item not found' });
          }
          const updated = { ...list[idx], ...body, id: itemId };
          list[idx] = updated;
          ledger[collection] = list;
          ledger.meta = { ...(ledger.meta || {}), isSampleData: false };
          await writeLedger(ledger, dataFile);
          const report = computeFinancialReport(ledger);
          return sendJson(res, 200, { item: updated, ledger, report });
        }

        if (req.method === 'DELETE' && itemId) {
          const filtered = list.filter((x) => x.id !== itemId);
          if (filtered.length === list.length) {
            return sendJson(res, 404, { error: 'Item not found' });
          }
          ledger[collection] = filtered;
          ledger.meta = { ...(ledger.meta || {}), isSampleData: false };
          await writeLedger(ledger, dataFile);
          const report = computeFinancialReport(ledger);
          return sendJson(res, 200, { deletedId: itemId, ledger, report });
        }
      }

      if (pathname.startsWith('/api/')) {
        return sendJson(res, 404, { error: 'API route not found' });
      }

      return serveStatic(pathname, res);
    } catch (err) {
      console.error('Server error:', err);
      return sendJson(res, 500, { error: err.message || 'Internal server error' });
    }
  });
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  const PORT = Number(process.env.PORT) || 3456;
  const server = createAppServer();
  server.listen(PORT, () => {
    console.log(`ArthaLedger server listening on http://localhost:${PORT}`);
  });
}
