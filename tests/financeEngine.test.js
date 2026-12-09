import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import {
  computeDeduplication,
  computeFinancialReport,
  computeFriendLedgerSummary,
  computeOtherExpensesSummary,
  computeRemainingMonths,
  parseQuickCommerceText,
  toMonthlyPremium,
} from '../shared/financeEngine.js';
import { createAppServer } from '../server/index.js';
import { createSampleLedger } from '../server/sampleData.js';

describe('Finance Engine — Deduplication & Calculations', () => {
  it('deduplicates Product EMIs billed inside matching Credit Card statements', () => {
    const emis = [
      {
        id: 'e1',
        productName: 'MacBook Air M3',
        monthlyEmi: 8250,
        remainingMonths: 7,
        paymentSource: 'credit_card',
        creditCardName: 'HDFC Millennia',
        creditCardBillId: 'b1',
        includedInCardBill: true,
      },
      {
        id: 'e2',
        productName: 'Washing Machine',
        monthlyEmi: 3400,
        remainingMonths: 4,
        paymentSource: 'bank_nbfc',
        creditCardName: '',
        creditCardBillId: null,
        includedInCardBill: false,
      },
    ];
    const bills = [
      {
        id: 'b1',
        cardName: 'HDFC Millennia',
        statementAmount: 24800,
        autoDeduplicateLinkedEmis: true,
      },
    ];

    const res = computeDeduplication(emis, bills);
    assert.equal(res.totalDeduplicated, 8250);
    assert.deepEqual(res.claimedEmiIds, ['e1']);
    assert.equal(res.billBreakdowns[0].nonEmiCardSpend, 24800 - 8250);
    assert.equal(res.potentialOverlaps.length, 0);
  });

  it('flags potential overlap when a credit card EMI is not marked includedInCardBill', () => {
    const emis = [
      {
        id: 'e1',
        productName: 'Sony Headphones',
        monthlyEmi: 2500,
        remainingMonths: 5,
        paymentSource: 'credit_card',
        creditCardName: 'ICICI Amazon Pay',
        creditCardBillId: null,
        includedInCardBill: false,
      },
    ];
    const bills = [
      {
        id: 'b1',
        cardName: 'ICICI Amazon Pay',
        statementAmount: 12000,
        autoDeduplicateLinkedEmis: true,
      },
    ];

    const res = computeDeduplication(emis, bills);
    assert.equal(res.totalDeduplicated, 0);
    assert.equal(res.potentialOverlaps.length, 1);
    assert.equal(res.potentialOverlaps[0].emiId, 'e1');
  });

  it('caps deduplication at statement amount and emits a warning if EMIs exceed bill', () => {
    const emis = [
      {
        id: 'e1',
        productName: 'TV EMI',
        monthlyEmi: 10000,
        remainingMonths: 6,
        paymentSource: 'credit_card',
        creditCardName: 'SBI Cashback',
        includedInCardBill: true,
      },
    ];
    const bills = [
      {
        id: 'b1',
        cardName: 'SBI Cashback',
        statementAmount: 6000,
        autoDeduplicateLinkedEmis: true,
      },
    ];

    const res = computeDeduplication(emis, bills);
    assert.equal(res.totalDeduplicated, 6000);
    assert.equal(res.warnings.length, 1);
  });

  it('normalizes insurance premiums into monthly equivalents', () => {
    assert.equal(toMonthlyPremium(12000, 'annual'), 1000);
    assert.equal(toMonthlyPremium(6000, 'half_yearly'), 1000);
    assert.equal(toMonthlyPremium(3000, 'quarterly'), 1000);
    assert.equal(toMonthlyPremium(1000, 'monthly'), 1000);
  });

  it('parses Swiggy and Zepto pasted lines accurately', () => {
    const parsed = parseQuickCommerceText(
      'Swiggy - Biryani Blues - ₹480 - 2026-12-05\nZepto | Late night ice cream | 310\nSwiggy Instamart, Milk and Fruits, 620, 2026-12-08'
    );
    assert.equal(parsed.length, 3);
    assert.equal(parsed[0].platform, 'Swiggy Food');
    assert.equal(parsed[0].amount, 480);
    assert.equal(parsed[0].date, '2026-12-05');
    assert.equal(parsed[1].platform, 'Zepto');
    assert.equal(parsed[1].isLateNight, true);
    assert.equal(parsed[2].platform, 'Swiggy Instamart');
    assert.equal(parsed[2].category, 'Groceries & Essentials');
  });

  it('computes remaining months from loan startDate and tenure', () => {
    const ref = new Date(2026, 11, 10); // Dec 2026
    assert.equal(computeRemainingMonths('2026-06', 24, 0, ref), 18);
    assert.equal(computeRemainingMonths('2024-01', 12, 5, ref), 0);
    assert.equal(computeRemainingMonths(undefined, undefined, 9, ref), 9);
  });

  it('summarizes bike maintenance, fuel, travel and trips expenses', () => {
    const res = computeOtherExpensesSummary(
      [
        { title: 'Service', category: 'Bike Maintenance', amount: 2500, date: '2026-12-03' },
        { title: 'Petrol', category: 'Fuel', amount: 1500, date: '2026-12-05' },
        { title: 'Trip', category: 'Trips & Holidays', amount: 5000, date: '2026-12-07' },
        { title: 'Old Trip', category: 'Trips & Holidays', amount: 8000, date: '2026-11-10' },
      ],
      '2026-12'
    );
    assert.equal(res.totalSpend, 9000);
    assert.equal(res.bikeAndFuelTotal, 4000);
    assert.equal(res.travelAndTripsTotal, 5000);
    assert.equal(res.count, 3);
  });

  it('nets give and get back balances per friend and ignores settled entries', () => {
    const res = computeFriendLedgerSummary([
      { friendName: 'Arjun', direction: 'give', amount: 3000, status: 'pending' },
      { friendName: 'arjun', direction: 'owe', amount: 850, status: 'pending' },
      { friendName: 'Karthik', direction: 'give', amount: 1200, status: 'settled' },
    ]);
    assert.equal(res.totalToGetBack, 3000);
    assert.equal(res.totalToGiveBack, 850);
    assert.equal(res.netFriendBalance, 2150);
    assert.equal(res.byFriend.length, 1);
    assert.equal(res.byFriend[0].netBalance, 2150);
  });

  it('computes full financial stability report and personalized suggestions', () => {
    const sample = createSampleLedger();
    sample.profile.userName = 'Loki';
    const report = computeFinancialReport(sample, { month: '2026-12' });

    assert.equal(report.profile.userName, 'Loki');
    assert.equal(report.liabilities.deduplicatedOverlapTotal, 8250);
    assert.ok(report.liabilities.netMonthlyLiabilities < report.liabilities.grossMonthlyLiabilities);
    assert.ok(report.cashflow.salaryDaysForDebt > 0);
    assert.equal(report.otherExpenses.totalSpend, 10350);
    assert.equal(report.friends.netFriendBalance, 4850);
    assert.ok(report.stability.score >= 0 && report.stability.score <= 100);
    assert.ok(report.suggestions.length >= 3);
    assert.ok(report.suggestions.some((s) => s.title.includes('Loki')));
    assert.equal(report.quickCommerce.orderCount, 10);
  });
});

describe('HTTP API Server Integration', () => {
  it('supports GET /api/ledger, POST/PATCH/DELETE items, and quick-commerce parse', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'arthaledger-test-'));
    const dataFile = path.join(tmpDir, 'ledger.json');
    const server = createAppServer({ dataFile });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      const initialRes = await fetch(`${baseUrl}/api/ledger`);
      assert.equal(initialRes.status, 200);
      const initialData = await initialRes.json();
      assert.ok(initialData.report.liabilities.deduplicatedOverlapTotal === 8250);

      // Add a new Product EMI linked to ICICI Amazon Pay
      const addRes = await fetch(`${baseUrl}/api/items/productEmis`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productName: 'Monitor 4K',
          merchantOrLender: 'Amazon',
          monthlyEmi: 2000,
          totalMonths: 6,
          remainingMonths: 6,
          interestRate: 0,
          paymentSource: 'credit_card',
          creditCardName: 'ICICI Amazon Pay',
          includedInCardBill: true,
          dueDay: 22,
        }),
      });
      assert.equal(addRes.status, 201);
      const addedData = await addRes.json();
      assert.equal(addedData.report.liabilities.deduplicatedOverlapTotal, 8250 + 2000);

      // Delete the added EMI
      const delRes = await fetch(`${baseUrl}/api/items/productEmis/${addedData.item.id}`, {
        method: 'DELETE',
      });
      assert.equal(delRes.status, 200);
      const afterDel = await delRes.json();
      assert.equal(afterDel.report.liabilities.deduplicatedOverlapTotal, 8250);

      // Parse quick commerce text
      const parseRes = await fetch(`${baseUrl}/api/quick-commerce/parse`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'Zepto - Milk & Bread - ₹250 - 2026-12-09' }),
      });
      assert.equal(parseRes.status, 200);
      const parseJson = await parseRes.json();
      assert.equal(parseJson.items.length, 1);
      assert.equal(parseJson.items[0].platform, 'Zepto');
    } finally {
      await new Promise((resolve) => server.close(resolve));
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
