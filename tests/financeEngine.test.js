import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import {
  computeCreditUtilization,
  computeDebtPayoffComparison,
  computeDeduplication,
  computeFinancialReport,
  computeFriendLedgerSummary,
  computeLoanPrepayment,
  computeLoanPrepaymentPlan,
  computeLoanPrincipalRemaining,
  computeAccountLiquidBreakdown,
  computeChitEndDate,
  computeChitFundItemSummary,
  computeChitsSummary,
  computeEndowmentWealthSummary,
  computeGoalsSummary,
  computeMetalPurityFactor,
  computeMonthlyTrends,
  computeOtherExpensesSummary,
  computeRemainingMonths,
  computeSubTaskProgress,
  computeUpcomingDueDates,
  deduplicateCreditCardCandidates,
  deduplicateImportedTransactions,
  findDuplicateCreditCardBillIds,
  formatMonthLabel,
  formatOrdinalDay,
  GRAMS_PER_POUN,
  isPolicyDueCurrentOrNextMonth,
  mergeLedgers,
  normalizePremiumPolicy,
  parseGmailCreditCardBill,
  parseGmailReceiptMessage,
  parseInsurancePolicyText,
  parseQuickCommerceText,
  parseSmsBackupXmlOrText,
  parseSmsTransactionMessage,
  parseUniversalStatementText,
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

    const outstanding = computeLoanPrincipalRemaining(
      {
        totalLoanAmount: 100000,
        interestRate: 12,
        monthlyEmi: 4707,
        startDate: '2026-06',
        tenureMonths: 24,
      },
      ref
    );
    // After 6 months of payments on 1L at 12%, principal should drop cleanly below 80,000
    assert.ok(outstanding > 75000 && outstanding < 80000);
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

  it('deducts current month when dueDay has passed and handles decimal rates like 22.07', () => {
    const ref = new Date(2026, 11, 10); // Dec 10, 2026
    // Due day 5 has passed -> Dec EMI also deducted (7 months elapsed -> 17 left)
    assert.equal(computeRemainingMonths('2026-06', 24, 0, ref, 5), 17);
    // Due day 15 has NOT passed -> 6 months elapsed -> 18 left
    assert.equal(computeRemainingMonths('2026-06', 24, 0, ref, 15), 18);

    const prinPassed = computeLoanPrincipalRemaining(
      {
        totalLoanAmount: 100000,
        interestRate: 22.07,
        monthlyEmi: 5200,
        startDate: '2026-06',
        tenureMonths: 24,
        dueDay: 5,
      },
      ref
    );
    const prinNotPassed = computeLoanPrincipalRemaining(
      {
        totalLoanAmount: 100000,
        interestRate: 22.07,
        monthlyEmi: 5200,
        startDate: '2026-06',
        tenureMonths: 24,
        dueDay: 15,
      },
      ref
    );
    assert.ok(prinPassed < prinNotPassed);
  });

  it('computes loan prepayment months & interest saved', () => {
    const res = computeLoanPrepayment(
      { principalRemaining: 300000, interestRate: 13.5, monthlyEmi: 11200 },
      5000
    );
    assert.ok(res.monthsSaved > 5);
    assert.ok(res.interestSaved > 15000);

    const fyPlan = computeLoanPrepaymentPlan(
      { principalRemaining: 400000, interestRate: 14, monthlyEmi: 12000 },
      { mode: 'annual_pct', annualPartPct: 25, annualPartCount: 2, preclosePenaltyPct: 0 }
    );
    assert.equal(fyPlan.partPaymentSchedule.length, 2);
    assert.ok(fyPlan.monthsSaved > 0);
    assert.ok(fyPlan.interestSaved > 0);

    const precloseOnly = computeLoanPrepaymentPlan(
      { principalRemaining: 200000, interestRate: 16, monthlyEmi: 8000 },
      { mode: 'preclose_only', preclosePenaltyPct: 2 }
    );
    assert.equal(precloseOnly.precloseNowTotal, 204000);
    assert.ok(precloseOnly.precloseNowInterestSaved > 0);
  });

  it('flags credit card utilization above 30% and tracks upcoming due dates & trends', () => {
    const util = computeCreditUtilization([
      { id: 'c1', cardName: 'HDFC', statementAmount: 45000, creditLimit: 100000 },
    ]);
    assert.equal(util.overallUtilizationPct, 45);
    assert.equal(util.highUtilizationCards.length, 1);

    const sample = createSampleLedger();
    const dues = computeUpcomingDueDates(sample, new Date(2026, 11, 10), 15);
    assert.ok(dues.length > 0);
    const trends = computeMonthlyTrends(sample, new Date(2026, 11, 10), 6);
    assert.equal(trends.length, 6);
  });

  it('merges local and remote ledgers per-item while honoring deletedAt tombstones', () => {
    const local = {
      meta: { updatedAt: '2026-12-10T02:00:00.000Z' },
      profile: { userName: 'Loki', monthlyIncome: 120000 },
      otherExpenses: [
        { id: 'e1', title: 'Petrol', amount: 500, updatedAt: '2026-12-10T01:00:00.000Z' },
        { id: 'e2', title: 'Old', amount: 300, updatedAt: '2026-12-10T02:00:00.000Z', deletedAt: '2026-12-10T02:00:00.000Z' },
      ],
    };
    const remote = {
      meta: { updatedAt: '2026-12-10T01:30:00.000Z' },
      profile: { userName: 'Loki', monthlyIncome: 120000 },
      otherExpenses: [
        { id: 'e2', title: 'Old', amount: 300, updatedAt: '2026-12-10T01:00:00.000Z' },
        { id: 'e3', title: 'Service', amount: 2200, updatedAt: '2026-12-10T01:30:00.000Z' },
      ],
    };
    const merged = mergeLedgers(local, remote);
    assert.equal(merged.otherExpenses.length, 3);
    const e2 = merged.otherExpenses.find((x) => x.id === 'e2');
    assert.ok(e2.deletedAt);
    assert.ok(merged.otherExpenses.some((x) => x.id === 'e3'));
  });

  it('parses universal pasted lines across Swiggy, Fuel, and Friend splits', () => {
    const items = parseUniversalStatementText(
      'Swiggy - Biryani - ₹420\nShell Petrol - ₹750\nLent ₹1200 to Arjun for trip'
    );
    assert.equal(items.length, 3);
    assert.equal(items[0].target, 'quickCommerceOrders');
    assert.equal(items[1].target, 'otherExpenses');
    assert.equal(items[1].payload.category, 'Fuel');
    assert.equal(items[2].target, 'friendTransactions');
    assert.equal(items[2].payload.friendName, 'Arjun');
  });

  it('parses Gmail receipts for Swiggy, Zomato, Amazon, Flipkart, Myntra, Rapido, Ola and rejects promos', () => {
    const swiggy = parseGmailReceiptMessage({
      id: 'm1',
      from: 'orders@swiggy.in',
      subject: 'Your Swiggy order #998812 delivered',
      bodyText: 'Grand Total: ₹460 Order ID: SWG998812',
      dateIso: '2026-11-18',
    });
    assert.equal(swiggy.target, 'quickCommerceOrders');
    assert.equal(swiggy.payload.platform, 'Swiggy Food');
    assert.equal(swiggy.payload.amount, 460);

    const zomato = parseGmailReceiptMessage({
      id: 'm2',
      from: 'noreply@zomato.com',
      subject: 'Your Zomato order receipt',
      bodyText: 'Total Paid: Rs. 535.00',
      dateIso: '2026-11-20',
    });
    assert.equal(zomato.payload.platform, 'Zomato');
    assert.equal(zomato.payload.amount, 535);

    const amazon = parseGmailReceiptMessage({
      id: 'm3',
      from: 'auto-confirm@amazon.in',
      subject: 'Your Amazon.in order of USB-C Cable',
      bodyText: 'Order #405-1234567-1234567 Order Total: INR 899.00',
      dateIso: '2026-11-22',
    });
    assert.equal(amazon.target, 'otherExpenses');
    assert.equal(amazon.payload.category, 'Online Shopping');
    assert.equal(amazon.payload.amount, 899);

    const rapido = parseGmailReceiptMessage({
      id: 'm4',
      from: 'receipts@rapido.bike',
      subject: 'Your Rapido Ride Invoice',
      bodyText: 'Total Fare ₹145.00 Ride ID: RPD44120',
      dateIso: '2026-11-25',
    });
    assert.equal(rapido.payload.category, 'Rides (Rapido / Ola)');
    assert.equal(rapido.payload.amount, 145);

    const promo = parseGmailReceiptMessage({
      id: 'm5',
      from: 'offers@myntra.com',
      subject: 'Flat 60% off! Save up to ₹1500 today',
      bodyText: 'Shop now and get discount worth ₹1500',
      dateIso: '2026-11-26',
    });
    assert.equal(promo, null);
  });

  it('deduplicates Gmail receipts against bank alerts, orderRef, and existing/deleted items', () => {
    const swiggyDirect = parseGmailReceiptMessage({
      id: 'msg-swiggy-1',
      from: 'orders@swiggy.in',
      subject: 'Swiggy Order Delivered',
      bodyText: 'Order Total ₹460',
      dateIso: '2026-11-18',
    });
    const bankAlertDuplicate = parseGmailReceiptMessage({
      id: 'msg-hdfc-1',
      from: 'alerts@hdfcbank.net',
      subject: 'UPI Transaction Alert',
      bodyText: 'Rs. 460.00 debited via UPI to SWIGGY on 2026-11-18',
      dateIso: '2026-11-18',
    });
    const amazonDeletedBefore = parseGmailReceiptMessage({
      id: 'msg-amz-old',
      from: 'auto-confirm@amazon.in',
      subject: 'Amazon.in order delivered',
      bodyText: 'Order Total: ₹1299',
      dateIso: '2026-10-05',
    });

    const deduped = deduplicateImportedTransactions(
      [bankAlertDuplicate, swiggyDirect, amazonDeletedBefore],
      {
        quickCommerceOrders: [],
        otherExpenses: [
          {
            id: 'exp-del',
            title: 'Deleted Amazon',
            category: 'Online Shopping',
            amount: 1299,
            date: '2026-10-05',
            sourceMessageId: 'msg-amz-old',
            deletedAt: '2026-11-01T00:00:00Z',
          },
        ],
      }
    );

    assert.equal(deduped.uniqueQuickCommerce.length, 1);
    assert.equal(deduped.uniqueQuickCommerce[0].sourceMessageId, 'msg-swiggy-1');
    assert.equal(deduped.uniqueOtherExpenses.length, 0);
    assert.equal(deduped.skippedDuplicates, 2);
  });

  it('ignores Amazon Pay ICICI credit card bills, scrubs co-brand cards, and dedups Gmail + SMS by Txn ID', () => {
    const iciciBill = parseGmailReceiptMessage({
      id: 'msg-icici-bill',
      from: 'estatement@icicibank.com',
      subject: 'Your Amazon Pay ICICI Bank Credit Card Statement for Nov 2026',
      bodyText: 'Total Amount Due: Rs. 34,250.00 Minimum Amount Due: Rs. 1,750.00 Due Date: 2026-12-18',
      dateIso: '2026-12-01',
    });
    assert.equal(iciciBill, null);

    const iciciCardPayment = parseSmsTransactionMessage({
      id: '9001',
      address: 'VK-ICICIB',
      body: 'Dear Customer, payment of Rs. 34,250.00 towards your Amazon Pay ICICI Credit Card XX1234 has been received.',
      dateIso: '2026-12-05',
    });
    assert.equal(iciciCardPayment, null);

    const swiggyViaAmazonCard = parseSmsTransactionMessage({
      id: '9002',
      address: 'VK-ICICIB',
      body: 'INR 485.00 spent on Amazon Pay ICICI Bank Credit Card XX1234 at BUNDL TECHNOLOGIES on 06-12-26. UPI Ref 432198765432. Avl Limit INR 1,40,000',
      dateIso: '2026-12-06',
    });
    assert.equal(swiggyViaAmazonCard.target, 'quickCommerceOrders');
    assert.equal(swiggyViaAmazonCard.payload.platform, 'Swiggy Food');
    assert.equal(swiggyViaAmazonCard.payload.amount, 485);
    assert.equal(swiggyViaAmazonCard.transactionId, '432198765432');

    const zomatoReceipt = parseGmailReceiptMessage({
      id: 'msg-zom-99',
      from: 'noreply@zomato.com',
      subject: 'Order summary from Zomato',
      bodyText: 'Item Total ₹390 Discount -₹50 Total Bill ₹340.00 UPI Ref 998877665544',
      dateIso: '2026-12-07',
    });
    assert.equal(zomatoReceipt.payload.platform, 'Zomato');
    assert.equal(zomatoReceipt.payload.amount, 340);

    const zomatoSms = parseSmsTransactionMessage({
      id: '9003',
      address: 'JD-HDFCBK',
      body: 'Sent Rs.340.00 from HDFC Bank A/c *4321 To ZOMATO on 07-12-26. Ref No 998877665544. Avl Bal Rs.25,000',
      dateIso: '2026-12-07',
    });
    assert.equal(zomatoSms.transactionId, '998877665544');

    const deduped = deduplicateImportedTransactions([zomatoSms, zomatoReceipt, swiggyViaAmazonCard], {
      quickCommerceOrders: [],
      otherExpenses: [],
    });
    assert.equal(deduped.uniqueQuickCommerce.length, 2);
    assert.equal(deduped.skippedDuplicates, 1);
    const keptZomato = deduped.uniqueQuickCommerce.find((x) => x.platform === 'Zomato');
    assert.equal(keptZomato.sourceMessageId, 'msg-zom-99');
    assert.equal(keptZomato.transactionId, '998877665544');
    assert.equal(formatMonthLabel('2026-12'), '2026 Dec');
    assert.equal(formatMonthLabel(''), 'All Months');
  });

  it('parses Android SMS Backup XML files safely without READ_SMS permission', () => {
    const xml = `
      <smses count="2">
        <sms address="VK-ICICIB" date="1796515200000" type="1" body="INR 510.00 spent on Amazon Pay ICICI Bank Credit Card XX1234 at ZOMATO. UPI Ref 556677889900." />
        <sms address="ME" date="1796515300000" type="2" body="Sent msg ignored" />
      </smses>
    `;
    const parsed = parseSmsBackupXmlOrText(xml);
    assert.equal(parsed.scannedCount, 2);
    assert.equal(parsed.candidates.length, 1);
    assert.equal(parsed.candidates[0].payload.platform, 'Zomato');
    assert.equal(parsed.candidates[0].payload.amount, 510);
    assert.equal(parsed.candidates[0].transactionId, '556677889900');
  });

  it('supports loan maturityDate, manual decimal principal, PF cooldowns, 90% High-Yield apps, Endowment wealth & friend CC bill exclusion', () => {
    // 1. Loan maturity date 2032-09-13 from 2026-12-10 -> 70 EMIs left; manual principal 89435.81 preserved
    const remBeforeDue = computeRemainingMonths('2023-01', 120, 73, new Date('2026-12-10T10:00:00'), 13, '2032-09-13');
    assert.equal(remBeforeDue, 70);
    const remAfterDue = computeRemainingMonths('2023-01', 120, 73, new Date('2026-12-15T10:00:00'), 13, '2032-09-13');
    assert.equal(remAfterDue, 69);

    const canaraBal = computeLoanPrincipalRemaining({
      totalLoanAmount: 100000,
      principalRemaining: 89435.81,
      useManualPrincipal: true,
      startDate: '2023-01',
      tenureMonths: 120,
      maturityDate: '2032-09-13',
      dueDay: 13,
      monthlyEmi: 1717,
      interestRate: 10.75,
    });
    assert.equal(canaraBal, 89435.81);

    // 2. PF Account restrictions (max % & cooldown) + 90% High-Yield Daily interest app
    const pfEligible = computeAccountLiquidBreakdown(
      {
        id: 'pf1',
        accountName: 'EPFO',
        bucketType: 'PF Account',
        balance: 200000,
        interestRate: 8.25,
        pfMaxWithdrawPct: 75,
        pfWithdrawFrequency: 'once_yearly',
      },
      new Date('2026-12-10T00:00:00Z')
    );
    assert.equal(pfEligible.liquidAvailable, 150000);
    assert.equal(pfEligible.lockedAmount, 50000);

    const pfCooldown = computeAccountLiquidBreakdown(
      {
        id: 'pf2',
        accountName: 'EPFO Recent',
        bucketType: 'PF Account',
        balance: 200000,
        interestRate: 8.25,
        pfMaxWithdrawPct: 75,
        pfWithdrawFrequency: 'once_yearly',
        pfLastWithdrawalDate: '2026-06-01',
      },
      new Date('2026-12-10T00:00:00Z')
    );
    assert.equal(pfCooldown.liquidAvailable, 0);
    assert.equal(pfCooldown.lockedAmount, 200000);

    const hyApp = computeAccountLiquidBreakdown({
      id: 'hy1',
      accountName: 'Stable Money / 7% Daily App',
      bucketType: 'High-Yield App',
      balance: 100000,
      interestRate: 7,
      interestCreditFreq: 'daily',
      instantWithdrawPct: 90,
    });
    assert.equal(hyApp.liquidAvailable, 90000);
    assert.equal(hyApp.lockedAmount, 10000);
    assert.ok(hyApp.periodicInterest > 18 && hyApp.periodicInterest < 20);

    // 3. Endowment insurance wealth & friend CC bill exclusion + Gmail CC bill parsing
    const endSummary = computeEndowmentWealthSummary(
      [
        {
          id: 'p1',
          policyName: 'LIC Jeevan Anand',
          category: 'Endowment/ULIP',
          amount: 24000,
          frequency: 'annual',
          startDate: '2022-01-01',
          payoutDate: '2032-01-01',
          expectedPayoutAmount: 450000,
        },
      ],
      new Date('2026-12-10T00:00:00Z')
    );
    assert.ok(endSummary.endowmentAccruedValue > 0);
    assert.equal(endSummary.endowmentProjectedPayout, 450000);

    const ccBill = parseGmailCreditCardBill({
      id: 'cc-mail-1',
      from: 'estatement@axisbank.com',
      subject: 'Your Axis Bank Credit Card statement ending XX9012',
      bodyText: 'Total Amount Due: Rs. 14,500.00 Minimum Amount Due: Rs. 725.00 Due Date: 2026-12-25',
      dateIso: '2026-12-05',
    });
    assert.equal(ccBill.cardLast4, '9012');
    assert.equal(ccBill.statementAmount, 14500);

    const friendReport = computeFinancialReport({
      profile: { monthlySalary: 100000, monthlyIncome: 100000, targetEmergencyMonths: 6 },
      loans: [],
      productEmis: [],
      creditCardBills: [
        {
          id: 'b-fr',
          cardName: 'Axis Flipkart',
          cardLast4: '9012',
          statementAmount: 14500,
          friendCoveredAmount: 14500,
          friendName: 'Karthik',
          minimumDue: 725,
          billingMonth: '2026-12',
          dueDate: '2026-12-25',
          isPaid: false,
          autoDeduplicateLinkedEmis: true,
          apr: 40,
        },
      ],
      rents: [],
      premiums: [],
      savingsAccounts: [],
      investments: [],
      goals: [
        {
          id: 'g1',
          title: 'Marriage & Gold',
          category: 'Wedding & Gold',
          targetAmount: 350000,
          savedAmount: 100000,
          status: 'active',
          subTasks: [
            { id: 's1', title: 'Gold 6 poun', completed: false },
            { id: 's2', title: 'Venue booking deposit', completed: true },
          ],
        },
      ],
      quickCommerceOrders: [],
    });
    assert.equal(friendReport.liabilities.ccBillsYourTotal, 0);
    assert.equal(friendReport.liabilities.netMonthlyLiabilities, 0);
    assert.equal(friendReport.goals.activeCount, 1);
    assert.equal(friendReport.goals.subTasksDone, 1);

    // 4. Precious metals 4-decimal gram + poun conversion + purity factors
    assert.equal(GRAMS_PER_POUN, 8);
    assert.ok(Math.abs(computeMetalPurityFactor('22K') - 22 / 24) < 0.0001);
    const metalReport = computeFinancialReport({
      profile: { monthlySalary: 100000, monthlyIncome: 100000, targetEmergencyMonths: 6 },
      loans: [],
      productEmis: [],
      creditCardBills: [],
      rents: [],
      premiums: [],
      savingsAccounts: [],
      investments: [
        {
          id: 'g-1',
          name: 'Digital Gold 24K',
          category: 'Gold / SGB',
          metalType: 'gold',
          metalPurity: '24K',
          metalGrams: 0.4,
          buyPricePerGram: 7800,
          investedAmount: 3120,
          currentValue: 3400,
          monthlySip: 0,
          expectedAnnualReturn: 10,
        },
        {
          id: 's-1',
          name: 'Silver 999 Bar',
          category: 'Silver & Other Metals',
          metalType: 'silver',
          metalPurity: '999',
          metalGrams: 125.125,
          buyPricePerGram: 92,
          investedAmount: 11511.5,
          currentValue: 12000,
          monthlySip: 0,
          expectedAnnualReturn: 8,
        },
      ],
      quickCommerceOrders: [],
    });
    assert.equal(metalReport.savingsAndInvestments.goldTotalGrams, 0.4);
    assert.equal(metalReport.savingsAndInvestments.goldTotalPoun, 0.05);
    assert.equal(metalReport.savingsAndInvestments.silverTotalGrams, 125.125);

    // 5. Sub-task progress with Poun target (6 poun) & Grams saved (0.4015g) + Re-evaluated CC parser
    const goldTaskProg = computeSubTaskProgress({
      title: 'Marriage Gold',
      criteria: 'poun',
      targetValue: 6,
      targetUnit: 'poun',
      savedValue: 0.4015,
      savedUnit: 'grams',
      completed: false,
    });
    assert.ok(Math.abs(goldTaskProg.pct - (0.4015 / 48) * 100) < 0.01);
    assert.ok(goldTaskProg.savedDisplay.includes('0.4015 g'));
    assert.ok(goldTaskProg.targetDisplay.includes('6 poun'));

    const savedCards = [
      { id: 'sc-1', cardName: 'Amazon Pay ICICI', bankName: 'ICICI', last4: '4321', othersUsageAmount: 0 },
      { id: 'sc-2', cardName: 'Axis Flipkart', bankName: 'Axis', last4: '9012', othersUsageAmount: 14500 },
    ];
    const novStmtInDec = parseGmailCreditCardBill(
      {
        id: 'stmt-nov',
        from: 'estatement@icicibank.com',
        subject: 'Your Amazon Pay ICICI Credit Card Statement for November 2026',
        bodyText: 'Card ending XX4321 Total Amount Due (Rs.): 18,450.00 Minimum Amount Due: Rs. 922.50 Due Date: 2026-12-20 Fuel surcharge waiver Rs. 35',
        dateIso: '2026-12-03',
      },
      savedCards
    );
    assert.equal(novStmtInDec.billingMonth, '2026-11');
    assert.equal(novStmtInDec.matchedSavedCardId, 'sc-1');
    assert.equal(novStmtInDec.statementAmount, 18450);

    const pdfOnlyStmt = parseGmailCreditCardBill(
      {
        id: 'stmt-pdf-only',
        from: 'alerts@axisbank.com',
        subject: 'Monthly Statement for November 2026 - Card ending 9012',
        bodyText: 'Please view attached PDF statement. Fuel surcharge waiver Rs. 27 credited.',
        dateIso: '2026-12-04',
      },
      savedCards
    );
    assert.equal(pdfOnlyStmt.statementAmount, 0);
    assert.equal(pdfOnlyStmt.amountInPdf, true);
    assert.equal(pdfOnlyStmt.matchedSavedCardId, 'sc-2');
  });

  it('computes Avalanche vs Snowball debt payoff, staged relief milestones, true runway, goal collisions & next actions', () => {
    const comp = computeDebtPayoffComparison(
      [
        {
          id: 'l-high',
          name: 'AlmaBetter DS',
          kind: 'Loan',
          principal: 58000,
          interestRate: 22.1,
          monthlyEmi: 7083,
          remainingMonths: 9,
        },
        {
          id: 'l-med',
          name: 'HDFC Personal',
          kind: 'Loan',
          principal: 375000,
          interestRate: 10.9,
          monthlyEmi: 10577,
          remainingMonths: 43,
        },
        {
          id: 'e-short',
          name: 'Phone EMI',
          kind: 'Gadget EMI',
          principal: 12000,
          interestRate: 0,
          monthlyEmi: 3000,
          remainingMonths: 4,
        },
      ],
      3000,
      new Date('2026-12-10T00:00:00Z')
    );

    assert.equal(comp.activeCount, 3);
    assert.ok(comp.weightedAvgInterestRate > 11 && comp.weightedAvgInterestRate < 14);
    assert.ok(comp.monthlyInterestBurn > 4000);
    assert.equal(comp.regular.milestones.length, 3);
    assert.equal(comp.regular.milestones[0].freedThisStage, 3000);
    assert.ok(comp.avalanche.months < comp.regular.months);
    assert.ok(comp.avalanche.interestSaved > 0);
    assert.equal(comp.snowball.payoffOrder[0].id, 'e-short');

    const report = computeFinancialReport(
      {
        profile: {
          userName: 'Loki',
          monthlySalary: 60000,
          monthlyIncome: 60000,
          liquidSavings: 0,
          targetEmergencyMonths: 6,
        },
        loans: [
          {
            id: 'l-high',
            name: 'AlmaBetter DS',
            loanType: 'Education',
            principalRemaining: 58000,
            useManualPrincipal: true,
            interestRate: 22.1,
            monthlyEmi: 7083,
            remainingMonths: 9,
          },
        ],
        productEmis: [],
        creditCardBills: [],
        rents: [{ id: 'r1', label: 'PG', monthlyAmount: 8000, dueDay: 5 }],
        premiums: [],
        savingsAccounts: [
          {
            id: 'sa-hy',
            accountName: 'Stable App',
            bucketType: 'High-Yield App',
            balance: 100000,
            instantWithdrawPct: 90,
            interestRate: 7,
            interestCreditFreq: 'daily',
          },
          {
            id: 'sa-pf',
            accountName: 'EPFO',
            bucketType: 'PF Account',
            balance: 100000,
            pfMaxWithdrawPct: 75,
            pfWithdrawFrequency: 'once_yearly',
            pfLastWithdrawalDate: '2026-11-01',
          },
        ],
        investments: [],
        goals: [
          {
            id: 'g-dental',
            title: 'Dental Treatment',
            category: 'Health & Dental',
            targetAmount: 250000,
            savedAmount: 10000,
            targetDate: '2027-03',
            status: 'active',
            subTasks: [],
          },
        ],
        quickCommerceOrders: [],
        otherExpenses: [
          { id: 'ox1', title: 'Fuel', category: 'Fuel', amount: 3000, date: '2026-12-05' },
        ],
      },
      { month: '2026-12' }
    );

    assert.equal(report.savingsAndInvestments.totalLiquidSavings, 90000);
    assert.equal(report.savingsAndInvestments.pfLockedTotal, 100000);
    assert.equal(report.savingsAndInvestments.holdLockedTotal, 10000);
    assert.ok(report.savingsAndInvestments.earliestUnlockDate);
    assert.equal(report.cashflow.essentialLivingBaseline, 3000);
    assert.ok(report.cashflow.emergencyRunwayMonths < report.cashflow.debtOnlyRunwayMonths);
    assert.ok(report.goals.collisions.length === 1);
    assert.equal(report.goals.collisions[0].status, 'crunch');
    assert.ok(report.stability.nextActions.length >= 2);
    assert.ok(report.suggestions.some((s) => s.id.startsWith('goal-collision-')));
  });

  it('parses CRED credit card payment confirmations, strips promo crore noise, and deduplicates PDF-only placeholders', () => {
    const savedCards = [
      { id: 'sc-7004', cardName: 'Amazon Pay ICICI', bankName: 'ICICI', last4: '7004' },
      { id: 'sc-5457', cardName: 'HDFC MoneyBack', bankName: 'HDFC', last4: '5457' },
    ];

    const credIcici = parseGmailCreditCardBill(
      {
        id: 'cred-msg-1',
        from: 'CRED <protect@cred.club>',
        subject: 'your credit card bill payment was successful',
        bodyText:
          'LOKESH, here is your payment confirmation Your credit card payment was successful in 4.8 seconds ICICI Bank •••• 7004 payment details amount paid ₹17,199.74 payment date Nov 30, 2026 credited to card Nov 30, 2026 CRED PROTECT Active latest statement detected bill amount 15th November, 2026 17,199.74 CRED protect detected over ₹809cr in extra charges',
        dateIso: '2026-11-30',
      },
      savedCards
    );
    assert.ok(credIcici);
    assert.equal(credIcici.cardLast4, '7004');
    assert.equal(credIcici.matchedSavedCardId, 'sc-7004');
    assert.equal(credIcici.statementAmount, 17199.74);
    assert.equal(credIcici.billingMonth, '2026-11');
    assert.equal(credIcici.dueDate, '2026-11-30');
    assert.equal(credIcici.isPaid, true);
    assert.equal(credIcici.paymentSource, 'CRED');

    const credHdfc = parseGmailCreditCardBill(
      {
        id: 'cred-msg-2',
        from: 'CRED <protect@cred.club>',
        subject: 'your credit card bill payment was successful',
        bodyText:
          'HDFC Bank •••• 5457 amount paid ₹1,862.00 payment date Nov 30, 2026 latest statement detected bill amount 22nd November, 2026 1,862.00 CRED protect detected over ₹821cr',
        dateIso: '2026-11-30',
      },
      savedCards
    );
    assert.ok(credHdfc);
    assert.equal(credHdfc.cardLast4, '5457');
    assert.equal(credHdfc.statementAmount, 1862);
    assert.equal(credHdfc.billingMonth, '2026-11');
    assert.equal(credHdfc.isPaid, true);

    // Ensure CRED CC payment never leaks into Spend receipts
    assert.equal(
      parseGmailReceiptMessage({
        id: 'cred-msg-1',
        from: 'CRED <protect@cred.club>',
        subject: 'your credit card bill payment was successful',
        bodyText: 'ICICI Bank •••• 7004 amount paid ₹17,199.74 via UPI',
        dateIso: '2026-11-30',
      }),
      null
    );

    // Merge PDF-only ₹0 ICICI email + CRED ₹17,199.74 email into ONE bill, upgrading existing ₹0 placeholder
    const pdfOnlyIcici = parseGmailCreditCardBill(
      {
        id: 'bank-pdf-icici',
        from: 'estatement@icicibank.com',
        subject: 'Amazon Pay ICICI Statement for November 2026 - •••• 7004',
        bodyText: 'Please open attached password-protected PDF statement.',
        dateIso: '2026-11-16',
      },
      savedCards
    );
    assert.equal(pdfOnlyIcici.statementAmount, 0);
    assert.equal(pdfOnlyIcici.amountInPdf, true);

    const dedupedBatch = deduplicateCreditCardCandidates([pdfOnlyIcici, credIcici, credHdfc], [
      {
        id: 'existing-zero-7004',
        cardName: 'Amazon Pay ICICI',
        cardLast4: '7004',
        statementAmount: 0,
        billingMonth: '2026-11',
        isPaid: false,
        sourceMessageId: 'older-pdf-7004',
      },
      {
        id: 'existing-paid-5457',
        cardName: 'HDFC MoneyBack',
        savedCardId: 'sc-5457',
        cardLast4: '5457',
        statementAmount: 1862,
        billingMonth: '2026-11',
        isPaid: true,
        sourceMessageId: 'older-cred-5457',
      },
    ]);
    // 5457 is already accurately tracked (skipped); 7004 merged to CRED ₹17,199.74 & targets existing row update
    assert.equal(dedupedBatch.length, 1);
    assert.equal(dedupedBatch[0].statementAmount, 17199.74);
    assert.equal(dedupedBatch[0].isPaid, true);
    assert.equal(dedupedBatch[0].existingBillIdToUpdate, 'existing-zero-7004');

    // Duplicate cleaner removes ₹0 placeholders and redundant same-card same-month rows
    const dupIds = findDuplicateCreditCardBillIds([
      { id: 'b1', cardName: 'HDFC', cardLast4: '0079', statementAmount: 0, billingMonth: '2026-11', sourceMessageId: 'm1' },
      { id: 'b2', cardName: 'ICICI', cardLast4: '7004', statementAmount: 0, billingMonth: '2026-11', sourceMessageId: 'm2' },
      { id: 'b3', cardName: 'ICICI', cardLast4: '7004', statementAmount: 17199.74, billingMonth: '2026-11', isPaid: true },
      { id: 'b4', cardName: 'ICICI', cardLast4: '7004', statementAmount: 17199.74, billingMonth: '2026-11', isPaid: false },
    ]);
    assert.equal(dupIds.length, 3);
    assert.ok(!dupIds.includes('b3'));

    // Multi-month paid + current statements do not double-count in monthly liabilities
    const multiMonthReport = computeFinancialReport({
      profile: { userName: 'Loki', monthlyIncome: 100000, liquidSavings: 100000 },
      creditCardBills: [
        { id: 'old-nov', cardName: 'ICICI', cardLast4: '7004', statementAmount: 17199.74, billingMonth: '2026-11', isPaid: true },
        { id: 'curr-dec', cardName: 'ICICI', cardLast4: '7004', statementAmount: 9400, billingMonth: '2026-12', isPaid: false },
      ],
    });
    assert.equal(multiMonthReport.liabilities.ccBillsTotal, 9400);
  });

  it('excludes paid CC bills from unpaid liabilities, includes savings contributions, security deposits, live metal rates & sync meta merge', () => {
    const baseLedger = {
      meta: { updatedAt: '2026-12-11T10:00:00Z', gmailLastSyncedAt: '2026-12-11T09:00:00Z' },
      profile: { userName: 'Loki', monthlySalary: 100000, monthlyIncome: 100000, liquidSavings: 0 },
      creditCardBills: [
        { id: 'c1', cardName: 'ICICI', cardLast4: '7004', statementAmount: 15000, billingMonth: '2026-12', isPaid: true },
        { id: 'c2', cardName: 'HDFC', cardLast4: '5457', statementAmount: 5000, billingMonth: '2026-12', isPaid: false },
      ],
      rents: [{ id: 'r1', label: 'PG', monthlyAmount: 8000, securityDeposit: 25000, dueDay: 5 }],
      savingsAccounts: [
        { id: 's1', accountName: 'Emergency', bucketType: 'Emergency Fund', balance: 50000, monthlyContribution: 4000, interestRate: 6 },
      ],
      investments: [
        {
          id: 'g1',
          name: 'Gold Coin',
          category: 'Gold / SGB',
          metalType: 'gold',
          metalPurity: '24K',
          metalGrams: 2,
          useLiveMetalPrice: true,
          investedAmount: 14000,
          currentValue: 15000,
          monthlySip: 2000,
          expectedAnnualReturn: 10,
        },
      ],
      goals: [
        {
          id: 'goal-wed',
          title: 'Wedding Gold',
          category: 'Wedding & Gold',
          targetAmount: 100000,
          savedAmount: 20000,
          status: 'active',
          subTasks: [
            { id: 'st1', title: 'Gold', criteria: 'grams', targetValue: 10, targetUnit: 'grams', savedValue: 0, linkWealthGold: true, completed: false },
          ],
        },
      ],
    };

    const rep = computeFinancialReport(baseLedger, {
      metalRates: { gold24kPerGram: 8000 },
    });
    // Paid CC ₹15,000 excluded from current netMonthlyLiabilities -> only ₹5,000 unpaid + ₹8,000 rent = ₹13,000
    assert.equal(rep.liabilities.ccBillsYourTotal, 20000);
    assert.equal(rep.liabilities.ccBillsUnpaid, 5000);
    assert.equal(rep.liabilities.netMonthlyLiabilities, 13000);
    // Live gold rate 2g * ₹8,000 = ₹16,000
    assert.equal(rep.savingsAndInvestments.totalPortfolioValue, 16000);
    // Security deposit ₹25,000 included in totalAssets & totalSecurityDeposits
    assert.equal(rep.savingsAndInvestments.totalSecurityDeposits, 25000);
    assert.equal(rep.cashflow.totalAssets, 50000 + 16000 + 25000);
    // Committed outflow includes ₹4,000 monthly savings contribution + ₹2,000 SIP + ₹13,000 liabilities = ₹19,000
    assert.equal(rep.cashflow.totalCommittedOutflow, 19000);
    // Linked Wealth Gold (₹16,000) flows automatically into Goals totalSaved (₹20,000 + ₹16,000 = ₹36,000)
    assert.equal(rep.goals.totalSaved, 36000);

    // Preserve latest Gmail & CC sync timestamps during mergeLedgers
    const merged = mergeLedgers(baseLedger, {
      meta: { updatedAt: '2026-12-11T08:00:00Z', ccGmailLastSyncedAt: '2026-12-11T10:30:00Z' },
      profile: { userName: 'Loki' },
    });
    assert.equal(merged.meta.gmailLastSyncedAt, '2026-12-11T09:00:00Z');
    assert.equal(merged.meta.ccGmailLastSyncedAt, '2026-12-11T10:30:00Z');
  });

  it('normalizes Single/Multi-Year insurance policies, amortizes annual cover cost, derives status, and parses policy documents', () => {
    const singlePolicy = {
      id: 'ins-sarv',
      policyName: 'HDFC ERGO Sarv Suraksha Plus',
      insurerName: 'HDFC ERGO',
      category: 'Loan / Credit Protection',
      sumInsured: 500000,
      billedAmount: 11800,
      amount: 11800,
      frequency: 'single_one_time',
      startDate: '2025-01-01',
      expiryDate: '2030-01-01',
      nextDueDate: null,
      isAutoRenew: false,
      linkedLiabilityOrAsset: 'HDFC Personal Loan',
      isAssignedToLender: true,
    };

    const norm = normalizePremiumPolicy(singlePolicy, new Date('2026-12-11T00:00:00'));
    assert.equal(norm.monthlyCashOutflow, 0);
    assert.equal(norm.policyStatus, 'Active');
    // 5-year paid-up ₹11,800 -> ~₹2,360/yr amortized protection cost
    assert.ok(norm.amortizedAnnualCost > 2300 && norm.amortizedAnnualCost < 2400);

    const expiringRenewable = normalizePremiumPolicy(
      {
        id: 'ins-exp',
        policyName: 'Bike 3-Yr Third Party',
        category: 'Motor / Vehicle',
        billedAmount: 3600,
        frequency: 'single_one_time',
        startDate: '2023-12-25',
        expiryDate: '2026-12-25',
        isAutoRenew: true,
      },
      new Date('2026-12-11T00:00:00')
    );
    assert.equal(expiringRenewable.policyStatus, 'Expiring Soon');

    // Upcoming dues exclude non-renewable Single/One-Time, but fire expiry reminder when renewable
    const dues = computeUpcomingDueDates(
      {
        premiums: [
          singlePolicy,
          {
            id: 'ins-exp',
            policyName: 'Bike 3-Yr Third Party',
            category: 'Motor / Vehicle',
            billedAmount: 3600,
            frequency: 'single_one_time',
            startDate: '2023-12-25',
            expiryDate: '2026-12-25',
            isAutoRenew: true,
          },
        ],
      },
      new Date('2026-12-11T00:00:00'),
      15
    );
    assert.equal(dues.length, 1);
    assert.ok(dues[0].title.includes('Bike 3-Yr Third Party'));
    assert.equal(dues[0].daysLeft, 14);

    // Report excludes Single/One-Time from recurring premiumsMonthly while preserving amortized annual metric
    const rep = computeFinancialReport({
      profile: { userName: 'Loki', monthlyIncome: 100000, liquidSavings: 100000 },
      premiums: [singlePolicy],
    });
    assert.equal(rep.liabilities.premiumsMonthly, 0);
    assert.equal(rep.liabilities.amortizedInsuranceAnnualTotal, norm.amortizedAnnualCost);

    // Policy PDF / Screenshot text parser
    const parsedDoc = parseInsurancePolicyText(
      `HDFC ERGO General Insurance
       Product Name: Sarv Suraksha Plus
       Policy Number: 29502099887700
       Master Policyholder: HDFC Bank Personal Loan
       Sum Insured: Rs. 5,00,000
       Base Premium: Rs. 10,000.00
       Total Premium Payable (incl. GST): Rs. 11,800.00
       Premium Frequency: Single
       Policy Start Date: 15/05/2025
       Policy End Date: 14/05/2030
       Eligible for Section 80D: Rs. 5,900.00
       Waiting Period: 24 months PED exclusion`,
      [{ id: 'l1', name: 'HDFC Personal Loan' }]
    );
    assert.equal(parsedDoc.insurerName, 'HDFC ERGO');
    assert.equal(parsedDoc.category, 'Loan / Credit Protection');
    assert.equal(parsedDoc.sumInsured, 500000);
    assert.equal(parsedDoc.billedAmount, 11800);
    assert.equal(parsedDoc.frequency, 'single_one_time');
    assert.equal(parsedDoc.startDate, '2025-05-15');
    assert.equal(parsedDoc.expiryDate, '2030-05-14');
    assert.equal(parsedDoc.nextDueDate, null);
    assert.equal(parsedDoc.isAssignedToLender, true);
    assert.ok(parsedDoc.linkedLiabilityOrAsset.includes('HDFC Personal Loan'));
    assert.equal(parsedDoc.taxDeductibleAmount, 5900);
    assert.ok(parsedDoc.lowConfidenceFields.includes('nomineeName'));
  });

  it('scores active vs expired insurance impact in Report, shields debt, and avoids mixing sample items into remote ledgers', () => {
    const expiredOnlyReport = computeFinancialReport({
      profile: { userName: 'Loki', monthlyIncome: 100000, liquidSavings: 100000 },
      premiums: [
        {
          id: 'p-exp',
          policyName: 'Old Health Cover',
          category: 'Health',
          sumInsured: 500000,
          billedAmount: 10000,
          amount: 10000,
          frequency: 'annual',
          startDate: '2024-01-01',
          expiryDate: '2025-01-01',
        },
      ],
    });
    assert.equal(expiredOnlyReport.liabilities.insuranceSummary.expiredCount, 1);
    assert.equal(expiredOnlyReport.liabilities.insuranceSummary.activeCount, 0);
    assert.ok(expiredOnlyReport.suggestions.some((s) => s.id === 'expired-insurance-policy'));
    assert.ok(expiredOnlyReport.suggestions.some((s) => s.id === 'missing-health-insurance'));

    const activeProtectedReport = computeFinancialReport({
      profile: { userName: 'Loki', monthlyIncome: 100000, liquidSavings: 100000 },
      loans: [
        {
          id: 'l1',
          name: 'HDFC Loan',
          loanType: 'Personal',
          principalRemaining: 300000,
          useManualPrincipal: true,
          interestRate: 11,
          monthlyEmi: 8000,
          remainingMonths: 40,
        },
      ],
      premiums: [
        {
          id: 'p-hl',
          policyName: 'Star Optima',
          category: 'Health',
          sumInsured: 1000000,
          billedAmount: 12000,
          amount: 12000,
          taxDeductibleAmount: 12000,
          frequency: 'annual',
          startDate: '2026-06-01',
          expiryDate: '2027-06-01',
        },
        {
          id: 'p-shield',
          policyName: 'Sarv Suraksha',
          category: 'Loan / Credit Protection',
          sumInsured: 300000,
          billedAmount: 9000,
          amount: 9000,
          frequency: 'single_one_time',
          startDate: '2026-01-01',
          expiryDate: '2030-01-01',
          isAssignedToLender: true,
        },
      ],
    });
    assert.equal(activeProtectedReport.liabilities.insuranceSummary.activeCount, 2);
    assert.equal(activeProtectedReport.liabilities.insuranceSummary.healthSumInsured, 1000000);
    assert.equal(activeProtectedReport.liabilities.insuranceSummary.debtShieldedAmount, 300000);
    assert.equal(activeProtectedReport.liabilities.insuranceSummary.tax80dEligibleTotal, 12000);

    // Ensure untouched sample ledger does not pollute real remote Drive ledger
    const sampleLocal = createSampleLedger();
    const realRemote = {
      meta: { isSampleData: false, updatedAt: '2026-12-01T00:00:00Z' },
      profile: { userName: 'Loki', monthlyIncome: 95000 },
      loans: [{ id: 'my-real-loan', name: 'My Real Loan', principalRemaining: 50000 }],
    };
    const merged = mergeLedgers(sampleLocal, realRemote);
    assert.equal(merged.loans.length, 1);
    assert.equal(merged.loans[0].id, 'my-real-loan');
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

describe('v6.8 Auction / ROSCA Chit Fund Tracker', () => {
  it('computes auto end date, tracks active chit under monthly Liabilities until endDate, and computes Running Total Profit/Loss', () => {
    assert.equal(computeChitEndDate('2025-01-10', 20), '2026-08-10');
    assert.equal(computeChitEndDate('2026-01-31', 2), '2026-02-28');

    const refDate = new Date(2026, 11, 13); // 2026-12-13
    const pastCompletedChit = {
      id: 'chit-completed',
      name: 'Completed 2L Chit',
      chitAmount: 200000,
      startDate: '2025-01-10',
      tenureMonths: 20,
      alreadyReceived: true,
      receivedAmount: 167000,
      monthlyDues: [
        { monthIndex: 1, month: '2025-01', dueAmount: 9350, isPaid: true },
        { monthIndex: 2, month: '2025-02', dueAmount: 8100, isPaid: true },
        { monthIndex: 3, month: '2025-03', dueAmount: 8550, isPaid: true },
        // Remaining dues through chit end:
        { monthIndex: 4, month: '2025-04', dueAmount: 134000, isPaid: true },
      ],
    };

    const pastSummary = computeChitFundItemSummary(pastCompletedChit, refDate);
    assert.equal(pastSummary.endDate, '2026-08-10');
    assert.equal(pastSummary.status, 'Completed');
    assert.equal(pastSummary.currentMonthlyDue, 0); // Stopped tracking under Liabilities after endDate
    assert.equal(pastSummary.baseMonthlyShare, 10000);
    assert.equal(pastSummary.totalPaidDues, 160000);
    assert.equal(pastSummary.receivedAmount, 167000);
    assert.equal(pastSummary.profitAmount, 7000);
    assert.equal(pastSummary.profitPct, 4.38);
    assert.equal(pastSummary.availableCashContribution, 0);

    const activeOngoingChit = {
      id: 'chit-active',
      name: 'Sarvesh_2L_2026',
      chitAmount: 200000,
      startDate: '2026-01-03',
      tenureMonths: 20, // ends 2027-08-03
      alreadyReceived: true,
      receivedAmount: 159000,
      monthlyDues: [
        { monthIndex: 11, month: '2026-11', dueAmount: 9100, isPaid: true },
        { monthIndex: 12, month: '2026-12', dueAmount: 9200, isPaid: true },
      ],
    };

    const chitsRollup = computeChitsSummary([pastCompletedChit, activeOngoingChit], refDate);
    assert.equal(chitsRollup.totalPaidDues, 178300);
    assert.equal(chitsRollup.totalReceivedAmount, 326000);
    assert.equal(chitsRollup.chitsMonthly, 9200);
    assert.equal(chitsRollup.chitAvailableCash, 0);

    const report = computeFinancialReport({
      meta: { isSampleData: false },
      profile: { userName: 'Loki', monthlyIncome: 95000, targetEmergencyMonths: 6 },
      loans: [],
      productEmis: [],
      creditCardBills: [],
      rents: [],
      premiums: [],
      savingsAccounts: [
        { id: 'sav-1', accountName: 'Bank', bucketType: 'Emergency Fund', balance: 50000, monthlyContribution: 0, interestRate: 3 },
      ],
      investments: [],
      quickCommerceOrders: [],
      otherExpenses: [],
      friendTransactions: [],
      goals: [],
      chitFunds: [pastCompletedChit, activeOngoingChit],
    });
    assert.equal(report.liabilities.chitsMonthly, 9200);
    assert.equal(report.liabilities.netMonthlyLiabilities, 9200);
    assert.equal(report.savingsAndInvestments.chitSummary.chitAvailableCash, 0);
    assert.equal(report.savingsAndInvestments.totalLiquidSavings, 50000);

    const merged = mergeLedgers(
      { meta: { isSampleData: false }, chitFunds: [pastCompletedChit] },
      { meta: { isSampleData: false }, chitFunds: [pastCompletedChit, activeOngoingChit] }
    );
    assert.equal(merged.chitFunds.length, 2);
  });
});

describe('v6.9 Focused Debt Window & Insurance Wealth Rules', () => {
  it('only surfaces insurance bills due in the current or next month inside Debts and hides single-paid or far-future policies', () => {
    const refDec = new Date(2026, 11, 13); // Dec 2026 -> cur 2026-12, next 2027-01

    assert.equal(
      isPolicyDueCurrentOrNextMonth(
        { id: 'p-single', billedAmount: 25000, frequency: 'single_one_time', startDate: '2026-01-01', expiryDate: '2027-01-15' },
        refDec
      ),
      false
    );
    assert.equal(
      isPolicyDueCurrentOrNextMonth(
        { id: 'p-zero', billedAmount: 0, frequency: 'annual', nextDueDate: '2026-12-20' },
        refDec
      ),
      false
    );
    assert.equal(
      isPolicyDueCurrentOrNextMonth(
        { id: 'p-far', billedAmount: 14000, frequency: 'annual', nextDueDate: '2027-06-15', expiryDate: '2027-06-15' },
        refDec
      ),
      false
    );
    assert.equal(
      isPolicyDueCurrentOrNextMonth(
        { id: 'p-next-mo', billedAmount: 12000, frequency: 'annual', nextDueDate: '2027-01-10', expiryDate: '2027-01-10' },
        refDec
      ),
      true
    );
    assert.equal(
      isPolicyDueCurrentOrNextMonth(
        { id: 'p-monthly', billedAmount: 1800, frequency: 'monthly', startDate: '2026-01-01', expiryDate: '2030-01-01', nextDueDate: '2026-12-18' },
        refDec
      ),
      true
    );
  });
});

describe('v7 Recurring Liabilities Splitup, Expense Trends & Pillar Rubrics', () => {
  it('separates monthly recurring liabilities from unpaid CC statements and annual insurance, formats ordinal days, and includes pillar rubrics', () => {
    assert.equal(formatOrdinalDay(1), '1st');
    assert.equal(formatOrdinalDay(2), '2nd');
    assert.equal(formatOrdinalDay(3), '3rd');
    assert.equal(formatOrdinalDay(11), '11th');
    assert.equal(formatOrdinalDay(22), '22nd');

    const report = computeFinancialReport(
      {
        meta: { isSampleData: false },
        profile: { userName: 'Loki', monthlyIncome: 76453, targetEmergencyMonths: 6 },
        loans: [
          { id: 'l1', name: 'Personal Loan', loanType: 'Personal', monthlyEmi: 12000, interestRate: 11, remainingMonths: 24 },
        ],
        productEmis: [],
        creditCardBills: [
          { id: 'cc1', cardName: 'HDFC', statementAmount: 18000, billingMonth: '2026-12', dueDate: '2026-12-25', isPaid: false, apr: 40 },
        ],
        rents: [{ id: 'r1', label: 'Flat', monthlyAmount: 8000, dueDay: 3, securityDeposit: 0 }],
        premiums: [
          { id: 'pm1', policyName: 'Monthly Rider', category: 'Personal Accident', billedAmount: 500, frequency: 'monthly', startDate: '2026-01-01', expiryDate: '2030-01-01', nextDueDate: '2026-12-20' },
          { id: 'pm2', policyName: 'Annual Health', category: 'Health', sumInsured: 1000000, billedAmount: 12000, frequency: 'annual', startDate: '2026-06-01', expiryDate: '2027-06-01', nextDueDate: '2027-06-01' },
        ],
        chitFunds: [
          { id: 'ch1', name: 'Active Chit', chitAmount: 200000, startDate: '2026-01-03', tenureMonths: 20, alreadyReceived: false, monthlyDues: [{ monthIndex: 12, month: '2026-12', dueAmount: 9200, isPaid: true }] },
        ],
        savingsAccounts: [{ id: 's1', accountName: 'Bank', bucketType: 'Emergency Fund', balance: 150000, monthlyContribution: 5000, interestRate: 3 }],
        investments: [],
        quickCommerceOrders: [{ id: 'q1', platform: 'Zepto', title: 'Milk', category: 'Groceries & Essentials', amount: 625, date: '2026-12-10' }],
        otherExpenses: [{ id: 'o1', title: 'Fuel', category: 'Fuel', amount: 2761, date: '2026-12-12' }],
        friendTransactions: [
          { id: 'f1', friendName: 'Arjun', direction: 'give', amount: 3000, status: 'pending', date: '2026-12-01' },
          { id: 'f2', friendName: 'Arjun', direction: 'owe', amount: 850, status: 'pending', date: '2026-12-02' },
        ],
        goals: [],
      },
      { month: '2026-12' }
    );

    // Monthly recurring = Loan (12000) + Rent (8000) + Active Chit (9200) + Monthly Ins (500) = 29700
    assert.equal(report.liabilities.insuranceMonthlyOnly, 500);
    assert.equal(report.liabilities.insurancePeriodicMonthlyEq, 1000);
    assert.equal(report.liabilities.unpaidCcNet, 18000);
    assert.equal(report.liabilities.recurringMonthlyLiabilities, 29700);
    // Net friend receivables/payables reconcile cleanly (Arjun netted to +2150 give)
    assert.equal(report.friends.netToGetBack, 2150);
    assert.equal(report.friends.netToGiveBack, 0);
    // All 5 stability pillars sum to 100 max pts and include rubric hints
    assert.equal(report.stability.pillars.reduce((s, p) => s + p.max, 0), 100);
    assert.ok(report.stability.pillars.every((p) => typeof p.hint === 'string' && p.hint.includes('pts')));
    // Monthly trend tracks monthwise living variable expenses
    assert.ok(report.monthlyTrends.length >= 6);
    const latestPt = report.monthlyTrends[report.monthlyTrends.length - 1];
    assert.equal(typeof latestPt.variableExpenses, 'number');
    assert.equal(typeof latestPt.totalMonthlyOutflow, 'number');
  });

  it('computes Deployable Asset Worth excluding goal-linked Gold, taken Chits & Endowment while including un-taken Chits & total EPF in assetAllocation', () => {
    const rep = computeFinancialReport({
      meta: { isSampleData: false },
      profile: { userName: 'Loki', monthlyIncome: 76453, targetEmergencyMonths: 6 },
      loans: [],
      productEmis: [],
      creditCardBills: [],
      rents: [],
      premiums: [
        {
          id: 'lic-1',
          policyName: 'LIC',
          category: 'Endowment/ULIP',
          billedAmount: 5756,
          frequency: 'quarterly',
          startDate: '2022-12-28',
          expiryDate: '2047-03-28',
          payoutDate: '2047-03-28',
          expectedPayoutAmount: 500000,
        },
      ],
      savingsAccounts: [
        { id: 's-hdfc', accountName: 'HDFC', bucketType: 'Bank Savings', balance: 508, monthlyContribution: 0, interestRate: 2.5 },
        { id: 's-epf', accountName: 'EPFO', bucketType: 'PF Account', balance: 239256, monthlyContribution: 7378, interestRate: 8.25, pfMaxWithdrawPct: 75, pfWithdrawFrequency: 'once_yearly' },
        { id: 's-kuv', accountName: 'Kuvera Surplus', bucketType: 'High-Yield App', balance: 1000, monthlyContribution: 0, interestRate: 6.7, instantWithdrawPct: 100 },
        { id: 's-slc', accountName: 'Slice Account', bucketType: 'High-Yield App', balance: 155, monthlyContribution: 0, interestRate: 6, instantWithdrawPct: 100 },
      ],
      investments: [
        { id: 'i-mf', name: 'MOTILAL OSWAL MIDCAP', category: 'Mutual Funds / SIP', investedAmount: 24998, currentValue: 27401, monthlySip: 1000 },
        { id: 'i-stk', name: 'Upstox', category: 'Stocks / Equity', investedAmount: 4391, currentValue: 8292, monthlySip: 0 },
        { id: 'i-slv', name: 'Aura Gold Silver', category: 'Silver & Other Metals', metalType: 'silver', metalGrams: 7.9733, investedAmount: 835, currentValue: 1251, useLiveMetalPrice: false },
        { id: 'i-gld', name: 'Aura Gold Gold', category: 'Gold / SGB', metalType: 'gold', metalGrams: 0.4015, investedAmount: 5680, currentValue: 5122, useLiveMetalPrice: false },
      ],
      chitFunds: [
        {
          id: 'ch-taken',
          name: 'Sarvesh_2L_2026',
          chitAmount: 200000,
          startDate: '2026-01-03',
          tenureMonths: 20,
          alreadyReceived: true,
          receivedAmount: 159000,
          monthlyDues: [{ monthIndex: 1, month: '2026-01', dueAmount: 10000, isPaid: true }],
        },
        {
          id: 'ch-untaken',
          name: 'Future Savings Chit',
          chitAmount: 100000,
          startDate: '2026-12-01',
          tenureMonths: 10,
          alreadyReceived: false,
          monthlyDues: [{ monthIndex: 1, month: '2026-12', dueAmount: 9000, isPaid: true }],
        },
      ],
      goals: [
        {
          id: 'g-marriage',
          title: 'Marriage',
          category: 'Wedding & Gold',
          targetAmount: 500000,
          savedAmount: 35000,
          status: 'active',
          subTasks: [{ id: 'st-1', title: 'Gold', unit: 'poun', targetQty: 6, currentQty: 0, linkWealthGold: true, completed: false }],
        },
      ],
      quickCommerceOrders: [],
      otherExpenses: [],
      friendTransactions: [],
    });

    // Cash+PF liquid (181105) + Motilal (27401) + Upstox (8292) + Silver (1251) = 218049 + Un-taken Chit (9000) = 227049
    assert.equal(rep.savingsAndInvestments.totalLiquidSavings, 181105);
    assert.equal(rep.savingsAndInvestments.deployableAssetWorth, 227049);
    // Goal-linked Gold, taken Chit, Locked PF & Endowment appear in excluded list
    assert.ok(rep.savingsAndInvestments.deployableExcluded.some((x) => x.label === 'Aura Gold Gold'));
    assert.ok(rep.savingsAndInvestments.deployableExcluded.some((x) => x.label === 'Sarvesh_2L_2026'));
    assert.ok(rep.savingsAndInvestments.deployableExcluded.some((x) => x.label === 'LIC'));
    // Total PF Account balance (239256) included in Investment Asset Allocation chart
    assert.equal(rep.savingsAndInvestments.pfTotalBalance, 239256);
    assert.equal(rep.savingsAndInvestments.assetAllocation['EPF / PF Account'], 239256);

    // Emergency burn = Recurring Liabilities (not inflated CC/annual insurance) + Essential Living, Runway = Deployable / Burn
    const repWithDebt = computeFinancialReport(
      {
        meta: { isSampleData: false },
        profile: { userName: 'Loki', monthlyIncome: 76453, targetEmergencyMonths: 6 },
        loans: [{ id: 'l1', name: 'Personal Loan', loanType: 'Personal', monthlyEmi: 21494, interestRate: 11, remainingMonths: 24 }],
        productEmis: [],
        creditCardBills: [{ id: 'cc1', cardName: 'HDFC', statementAmount: 20000, billingMonth: '2026-12', dueDate: '2026-12-25', isPaid: false, apr: 40 }],
        rents: [{ id: 'r1', label: 'PG', monthlyAmount: 8000, dueDay: 3, securityDeposit: 0 }],
        premiums: [{ id: 'p1', policyName: 'Health', category: 'Health', billedAmount: 12000, frequency: 'annual', startDate: '2026-06-01', expiryDate: '2027-06-01', nextDueDate: '2027-06-01' }],
        chitFunds: [],
        savingsAccounts: [{ id: 's1', accountName: 'Cash+PF', bucketType: 'Emergency Fund', balance: 181105, monthlyContribution: 0, interestRate: 3 }],
        investments: [{ id: 'i1', name: 'MF', category: 'Mutual Funds / SIP', investedAmount: 30000, currentValue: 36944, monthlySip: 0 }],
        quickCommerceOrders: [],
        otherExpenses: [],
        friendTransactions: [],
        goals: [],
      },
      { month: '2026-12' }
    );
    assert.equal(repWithDebt.liabilities.recurringMonthlyLiabilities, 29494);
    assert.equal(repWithDebt.cashflow.essentialMonthlyBurn, 29494);
    assert.equal(repWithDebt.savingsAndInvestments.deployableAssetWorth, 218049);
    assert.ok(repWithDebt.cashflow.emergencyRunwayMonths > 7.3); // 218049 / 29494 ≈ 7.39 mo
    assert.equal(repWithDebt.stability.pillars.find((p) => p.key === 'dti')?.score, 15); // ~38.6% recurring DTI -> 15/25 pts
  });
});
