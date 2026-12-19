// Shared financial calculation, smart CC/EMI deduplication, quick-commerce parsing,
// and stability advice engine used by both the Node API and React frontend.

/**
 * @param {string} s
 * @returns {string}
 */
export function normalizeName(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Compute policy duration in days when startDate & expiryDate are valid ISO dates.
 */
function computePolicyDurationDays(startDate, expiryDate, frequency) {
  if (startDate && expiryDate && /^\d{4}-\d{2}-\d{2}/.test(startDate) && /^\d{4}-\d{2}-\d{2}/.test(expiryDate)) {
    const s = Date.parse(`${startDate.slice(0, 10)}T00:00:00Z`);
    const e = Date.parse(`${expiryDate.slice(0, 10)}T00:00:00Z`);
    if (!Number.isNaN(s) && !Number.isNaN(e) && e > s) {
      return Math.max(1, Math.round((e - s) / 86400000));
    }
  }
  switch (frequency) {
    case 'monthly':
      return 30.4375;
    case 'quarterly':
      return 91.3125;
    case 'half_yearly':
      return 182.625;
    case 'multi_year':
      return 730.5;
    case 'single_one_time':
    case 'annual':
    default:
      return 365.25;
  }
}

/**
 * Normalize insurance/other premium amount into a recurring monthly cash-outflow equivalent.
 * Single / One-Time paid-up policies contribute ₹0 to recurring monthly outflow.
 * Multi-Year policies amortize smoothly across policy duration in days.
 */
export function toMonthlyPremium(amount, frequency, startDate, expiryDate) {
  const val = Number(amount) || 0;
  switch (frequency) {
    case 'single_one_time':
      return 0;
    case 'multi_year': {
      const days = computePolicyDurationDays(startDate, expiryDate, 'multi_year');
      const years = Math.max(1, days / 365.25);
      return val / (years * 12);
    }
    case 'quarterly':
      return val / 3;
    case 'half_yearly':
      return val / 6;
    case 'annual':
      return val / 12;
    case 'monthly':
    default:
      return val;
  }
}

/**
 * Migrate legacy or partial insurance policies safely, deriving policyStatus,
 * amortizedAnnualCost, and recurring monthlyCashOutflow.
 */
export function normalizePremiumPolicy(policy, refDate = new Date()) {
  const billedAmount = Math.max(0, Number(policy?.billedAmount ?? policy?.amount) || 0);
  const frequency = policy?.frequency || 'annual';
  const startDate = policy?.startDate ? String(policy.startDate).slice(0, 10) : undefined;
  const expiryDate = policy?.expiryDate ? String(policy.expiryDate).slice(0, 10) : undefined;
  const nextDueDate =
    frequency === 'single_one_time'
      ? null
      : policy?.nextDueDate
      ? String(policy.nextDueDate).slice(0, 10)
      : null;
  const isAutoRenew =
    policy?.isAutoRenew !== undefined ? Boolean(policy.isAutoRenew) : frequency !== 'single_one_time';
  const durationDays = Math.round(computePolicyDurationDays(startDate, expiryDate, frequency));
  const durationYears = Math.max(0.08, durationDays / 365.25);

  // Effective annual protection cost across term (for Single / Multi-Year analytics)
  let amortizedAnnualCost = 0;
  if (frequency === 'single_one_time' || frequency === 'multi_year') {
    amortizedAnnualCost = Math.round(billedAmount / durationYears);
  } else {
    amortizedAnnualCost = Math.round(toMonthlyPremium(billedAmount, frequency, startDate, expiryDate) * 12);
  }

  const monthlyCashOutflow = toMonthlyPremium(billedAmount, frequency, startDate, expiryDate);

  const todayMs = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate()).getTime();
  let policyStatus = 'Active';
  if (expiryDate && /^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) {
    const expMs = Date.parse(`${expiryDate}T00:00:00`);
    if (!Number.isNaN(expMs)) {
      const daysToExp = Math.round((expMs - todayMs) / 86400000);
      if (daysToExp < 0) policyStatus = 'Expired';
      else if (daysToExp <= 30) policyStatus = 'Expiring Soon';
    }
  }
  if (policyStatus === 'Active' && startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
    const startMs = Date.parse(`${startDate}T00:00:00`);
    if (!Number.isNaN(startMs) && startMs > todayMs) {
      policyStatus = 'Upcoming';
    }
  }

  const rawCat = policy?.category || 'Other';
  const category = rawCat === 'Motor' ? 'Motor / Vehicle' : rawCat;

  return {
    id: policy?.id || '',
    policyName: policy?.policyName || 'Insurance Policy',
    insurerName: policy?.insurerName || '',
    category,
    sumInsured: Math.max(0, Number(policy?.sumInsured) || 0),
    billedAmount,
    frequency,
    startDate,
    expiryDate,
    nextDueDate,
    isAutoRenew,
    durationDays,
    amortizedAnnualCost,
    monthlyCashOutflow,
    policyStatus,
    policyNumber: policy?.policyNumber || '',
    nomineeName: policy?.nomineeName || '',
    linkedLiabilityOrAsset: policy?.linkedLiabilityOrAsset || '',
    isAssignedToLender: Boolean(policy?.isAssignedToLender),
    taxDeductibleAmount:
      policy?.taxDeductibleAmount !== undefined ? Math.max(0, Number(policy.taxDeductibleAmount) || 0) : undefined,
    waitingPeriodNotes: policy?.waitingPeriodNotes || '',
  };
}

/**
 * Return true only if an insurance policy has a bill due in the current or next calendar month
 * (excludes paid-up Single / One-Time policies, ₹0 policies, and far-future annual renewals from Debts view).
 */
export function isPolicyDueCurrentOrNextMonth(policy, refDate = new Date()) {
  if (!policy || policy.deletedAt) return false;
  const norm = policy.policyStatus ? policy : normalizePremiumPolicy(policy, refDate);
  if (norm.billedAmount <= 0 || norm.frequency === 'single_one_time') return false;
  if (norm.frequency === 'monthly') return norm.policyStatus !== 'Expired';
  const curYm = `${refDate.getFullYear()}-${String(refDate.getMonth() + 1).padStart(2, '0')}`;
  const nxtDt = new Date(refDate.getFullYear(), refDate.getMonth() + 1, 1);
  const nextYm = `${nxtDt.getFullYear()}-${String(nxtDt.getMonth() + 1).padStart(2, '0')}`;
  if (norm.nextDueDate) {
    const dueYm = String(norm.nextDueDate).slice(0, 7);
    if (dueYm === curYm || dueYm === nextYm) return true;
  }
  if (norm.isAutoRenew && norm.expiryDate) {
    const expYm = String(norm.expiryDate).slice(0, 7);
    if (expYm === curYm || expYm === nextYm) return true;
  }
  return false;
}

/**
 * Compute remaining months from startDate (YYYY-MM or YYYY-MM-DD) and total tenure,
 * or directly from an explicit maturityDate (YYYY-MM-DD) when provided.
 * If dueDay is provided and today's date >= dueDay in the current month,
 * the current month's EMI is counted as already paid/deducted.
 */
export function computeRemainingMonths(
  startDate,
  tenureMonths,
  fallbackRemaining,
  refDate = new Date(),
  dueDay,
  maturityDate
) {
  if (maturityDate && /^\d{4}-\d{2}/.test(String(maturityDate))) {
    const parts = String(maturityDate).split('-');
    const matYear = Number(parts[0]);
    const matMonth = Number(parts[1]);
    const matDay = Number(parts[2]) || 1;
    if (matYear > 1900 && matMonth >= 1 && matMonth <= 12) {
      const refYear = refDate.getFullYear();
      const refMonth = refDate.getMonth() + 1;
      const monthDiff = (matYear - refYear) * 12 + (matMonth - refMonth);
      if (monthDiff < 0) return 0;
      const effectiveDueDay = Math.min(31, Math.max(1, Number(dueDay) || matDay));
      const includesCurrentMonth = refDate.getDate() < effectiveDueDay ? 1 : 0;
      return Math.max(0, monthDiff + includesCurrentMonth);
    }
  }

  const tenure = Number(tenureMonths);
  if (startDate && /^\d{4}-\d{2}/.test(startDate) && tenure > 0) {
    const [yStr, mStr] = startDate.split('-');
    const startYear = Number(yStr);
    const startMonth = Number(mStr);
    if (startYear > 1900 && startMonth >= 1 && startMonth <= 12) {
      const refYear = refDate.getFullYear();
      const refMonth = refDate.getMonth() + 1;
      const monthDiff = (refYear - startYear) * 12 + (refMonth - startMonth);
      let elapsed = Math.max(0, monthDiff);
      const due = Number(dueDay);
      if (monthDiff >= 0 && due >= 1 && due <= 31 && refDate.getDate() >= due) {
        elapsed = Math.min(tenure, elapsed + 1);
      }
      return Math.max(0, tenure - elapsed);
    }
  }
  return Math.max(0, Number(fallbackRemaining) || 0);
}

/**
 * Auto-calculate remaining principal outstanding using totalLoanAmount, startDate,
 * tenureMonths, interestRate (% p.a.), monthlyEmi, and dueDay via reducing-balance amortization.
 * Returns exact manual principalRemaining when useManualPrincipal is enabled (preserving decimals).
 * @param {object} loan
 * @param {Date} [refDate]
 * @returns {number}
 */
export function computeLoanPrincipalRemaining(loan, refDate = new Date()) {
  if (loan?.useManualPrincipal && Number(loan?.principalRemaining) >= 0) {
    return Math.max(0, Number(loan.principalRemaining) || 0);
  }
  const totalPrincipal = Math.max(0, Number(loan?.totalLoanAmount) || 0);
  const tenure = Number(loan?.tenureMonths) || 0;

  if (totalPrincipal > 0 && loan?.startDate && tenure > 0) {
    const rem = computeRemainingMonths(
      loan.startDate,
      tenure,
      loan.remainingMonths,
      refDate,
      loan.dueDay,
      loan.maturityDate
    );
    if (rem <= 0) return 0;
    const elapsed = Math.max(0, tenure - rem);
    if (elapsed === 0) return totalPrincipal;

    const annualRate = Math.max(0, Number(loan?.interestRate) || 0);
    const r = annualRate / 100 / 12;
    let emi = Math.max(0, Number(loan?.monthlyEmi) || 0);

    if (emi <= 0) {
      emi =
        r > 0
          ? (totalPrincipal * r * Math.pow(1 + r, tenure)) / (Math.pow(1 + r, tenure) - 1)
          : totalPrincipal / tenure;
    }

    let bal = totalPrincipal;
    for (let i = 0; i < elapsed; i += 1) {
      const interest = bal * r;
      bal = Math.max(0, bal + interest - emi);
      if (bal <= 0) break;
    }
    return Math.round(bal);
  }

  return Math.max(0, Number(loan?.principalRemaining) || 0);
}

/**
 * Format INR cleanly using Indian numbering system (1,25,000).
 * @param {number} amount
 * @returns {string}
 */
export function formatINR(amount) {
  const rounded = Math.round(Number(amount) || 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(rounded);
}

const MONTH_SHORT_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Format YYYY-MM (e.g. '2026-12') into readable '2026 Dec'.
 * @param {string|undefined} ym
 * @returns {string}
 */
export function formatMonthLabel(ym) {
  if (!ym) return 'All Months';
  const match = String(ym).match(/^(\d{4})-(\d{2})$/);
  if (!match) return String(ym);
  const idx = Number(match[2]) - 1;
  if (idx < 0 || idx > 11) return String(ym);
  return `${match[1]} ${MONTH_SHORT_NAMES[idx]}`;
}

/**
 * Format a day of month with English ordinal suffix (1st, 2nd, 3rd, 4th...).
 * @param {number|string|undefined} day
 * @returns {string}
 */
export function formatOrdinalDay(day) {
  const n = Math.round(Number(day) || 0);
  if (n <= 0) return '';
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

/**
 * Smart deduplication between Credit Card Bills and Product EMIs.
 * If a Product EMI is billed on a Credit Card and marked as includedInCardBill,
 * its monthly EMI is subtracted from the combined gross liabilities so it isn't double-counted.
 *
 * @param {Array} productEmis
 * @param {Array} creditCardBills
 */
export function computeDeduplication(productEmis = [], creditCardBills = []) {
  const activeEmis = productEmis.filter(
    (e) =>
      computeRemainingMonths(e.startDate, e.totalMonths, e.remainingMonths, new Date(), e.dueDay) > 0
  );
  const claimedEmiIds = new Set();
  const billBreakdowns = [];
  const warnings = [];
  let totalDeduplicated = 0;

  for (const bill of creditCardBills) {
    const statementAmount = Math.max(0, Number(bill.statementAmount) || 0);
    const friendCoveredAmount = Math.min(
      statementAmount,
      Math.max(0, Number(bill.friendCoveredAmount) || 0)
    );
    const yourBillAmount = Math.max(0, statementAmount - friendCoveredAmount);
    const billCardNorm = normalizeName(bill.cardName);
    const autoDedup = bill.autoDeduplicateLinkedEmis !== false;

    const matchedEmis = [];
    if (autoDedup) {
      for (const emi of activeEmis) {
        if (claimedEmiIds.has(emi.id)) continue;
        if (emi.paymentSource !== 'credit_card' || !emi.includedInCardBill) continue;

        const explicitMatch = emi.creditCardBillId && emi.creditCardBillId === bill.id;
        const emiCardNorm = normalizeName(emi.creditCardName);
        const nameMatch =
          !emi.creditCardBillId &&
          billCardNorm.length >= 3 &&
          emiCardNorm.length >= 3 &&
          (billCardNorm === emiCardNorm ||
            billCardNorm.includes(emiCardNorm) ||
            emiCardNorm.includes(billCardNorm));

        if (explicitMatch || nameMatch) {
          matchedEmis.push(emi);
          claimedEmiIds.add(emi.id);
        }
      }
    }

    const rawMatchedEmiSum = matchedEmis.reduce(
      (sum, e) => sum + Math.max(0, Number(e.monthlyEmi) || 0),
      0
    );

    let deduplicatedAmount = rawMatchedEmiSum;
    if (rawMatchedEmiSum > yourBillAmount && matchedEmis.length > 0) {
      deduplicatedAmount = yourBillAmount;
      if (yourBillAmount > 0) {
        warnings.push({
          billId: bill.id,
          cardName: bill.cardName,
          message: `Linked EMIs (${formatINR(rawMatchedEmiSum)}) exceed your "${bill.cardName}" bill share (${formatINR(yourBillAmount)}). Deduplication capped at ${formatINR(yourBillAmount)}.`,
        });
      }
    }

    totalDeduplicated += deduplicatedAmount;

    billBreakdowns.push({
      billId: bill.id,
      cardName: bill.cardName,
      statementAmount,
      friendCoveredAmount,
      yourBillAmount,
      deduplicatedEmiAmount: deduplicatedAmount,
      nonEmiCardSpend: Math.max(0, yourBillAmount - deduplicatedAmount),
      linkedEmis: matchedEmis.map((e) => ({
        id: e.id,
        productName: e.productName,
        monthlyEmi: Number(e.monthlyEmi) || 0,
      })),
    });
  }

  // Detect potential overlaps where user might have forgotten to link an EMI to a CC bill
  const potentialOverlaps = [];
  for (const emi of activeEmis) {
    if (claimedEmiIds.has(emi.id)) continue;
    const emiCardHint = normalizeName(emi.creditCardName || emi.merchantOrLender);
    if (!emiCardHint) continue;

    for (const bill of creditCardBills) {
      const billCardNorm = normalizeName(bill.cardName);
      if (
        billCardNorm.length >= 3 &&
        (emiCardHint.includes(billCardNorm) || billCardNorm.includes(emiCardHint))
      ) {
        potentialOverlaps.push({
          emiId: emi.id,
          productName: emi.productName,
          monthlyEmi: Number(emi.monthlyEmi) || 0,
          billId: bill.id,
          cardName: bill.cardName,
          reason:
            emi.paymentSource === 'credit_card'
              ? `"${emi.productName}" is on ${emi.creditCardName || bill.cardName} but not marked as included in bill.`
              : `"${emi.productName}" lender mentions ${bill.cardName} — check if billed on card.`,
        });
        break;
      }
    }
  }

  return {
    totalDeduplicated,
    claimedEmiIds: Array.from(claimedEmiIds),
    billBreakdowns,
    potentialOverlaps,
    warnings,
  };
}

/**
 * Filter quick-commerce orders for a given YYYY-MM month prefix (or all if omitted).
 * @param {Array} orders
 * @param {string} [monthPrefix]
 */
export function filterOrdersByMonth(orders = [], monthPrefix) {
  if (!monthPrefix) return orders;
  return orders.filter((o) => String(o.date || '').startsWith(monthPrefix));
}

/**
 * Summarize Swiggy & Zepto orders.
 * @param {Array} orders
 * @param {string} [targetMonth] YYYY-MM
 */
export function computeQuickCommerceSummary(orders = [], targetMonth) {
  const activeOrders = targetMonth ? filterOrdersByMonth(orders, targetMonth) : orders;

  let swiggyFoodTotal = 0;
  let swiggyFoodCount = 0;
  let swiggyInstamartTotal = 0;
  let swiggyInstamartCount = 0;
  let zeptoTotal = 0;
  let zeptoCount = 0;
  let zomatoTotal = 0;
  let zomatoCount = 0;
  let feesTotal = 0;
  let impulseTotal = 0;
  let impulseCount = 0;
  let groceriesTotal = 0;

  const byCategory = {};

  for (const order of activeOrders) {
    const amount = Math.max(0, Number(order.amount) || 0);
    const fees = Math.max(0, Number(order.feesAndTip) || 0);
    feesTotal += fees;

    if (order.platform === 'Swiggy Food') {
      swiggyFoodTotal += amount;
      swiggyFoodCount += 1;
    } else if (order.platform === 'Swiggy Instamart') {
      swiggyInstamartTotal += amount;
      swiggyInstamartCount += 1;
    } else if (order.platform === 'Zepto') {
      zeptoTotal += amount;
      zeptoCount += 1;
    } else if (order.platform === 'Zomato') {
      zomatoTotal += amount;
      zomatoCount += 1;
    }

    const cat = order.category || 'Meals / Restaurant';
    byCategory[cat] = (byCategory[cat] || 0) + amount;

    if (cat === 'Groceries & Essentials') {
      groceriesTotal += amount;
    }
    if (
      order.isLateNight ||
      cat === 'Snacks & Cravings' ||
      cat === 'Late-Night Impulse' ||
      cat === 'Coffee / Beverages'
    ) {
      impulseTotal += amount;
      impulseCount += 1;
    }
  }

  const totalSpend = swiggyFoodTotal + swiggyInstamartTotal + zeptoTotal + zomatoTotal;
  const orderCount = activeOrders.length;
  const averageOrderValue = orderCount > 0 ? totalSpend / orderCount : 0;

  return {
    totalSpend,
    orderCount,
    averageOrderValue,
    swiggyTotal: swiggyFoodTotal + swiggyInstamartTotal,
    swiggyFoodTotal,
    swiggyFoodCount,
    swiggyInstamartTotal,
    swiggyInstamartCount,
    zeptoTotal,
    zeptoCount,
    zomatoTotal,
    zomatoCount,
    feesTotal,
    impulseTotal,
    impulseCount,
    groceriesTotal,
    discretionaryDeliverySpend: Math.max(0, totalSpend - groceriesTotal),
    projectedAnnualSpend: totalSpend * 12,
    byCategory,
  };
}

/**
 * Summarize Bike Maintenance, Fuel, Travel, Trips and other lifestyle expenses.
 * @param {Array} expenses
 * @param {string} [targetMonth]
 */
export function computeOtherExpensesSummary(expenses = [], targetMonth) {
  const notDeleted = expenses.filter((e) => !e.deletedAt);
  const active = targetMonth ? filterOrdersByMonth(notDeleted, targetMonth) : notDeleted;
  let totalSpend = 0;
  let bikeAndFuelTotal = 0;
  let travelAndTripsTotal = 0;
  let onlineShoppingTotal = 0;
  let ridesTotal = 0;
  let latestServiceOdometerKm = null;
  let latestServiceDate = null;
  const byCategory = {};

  for (const exp of notDeleted) {
    if (exp.category === 'Bike Maintenance' && Number(exp.odometerKm) > 0) {
      if (!latestServiceDate || String(exp.date || '') >= latestServiceDate) {
        latestServiceDate = exp.date || null;
        latestServiceOdometerKm = Number(exp.odometerKm);
      }
    }
  }

  for (const exp of active) {
    const amt = Math.max(0, Number(exp.amount) || 0);
    const cat = exp.category || 'Shopping & Other';
    totalSpend += amt;
    byCategory[cat] = (byCategory[cat] || 0) + amt;

    if (cat === 'Bike Maintenance' || cat === 'Fuel') {
      bikeAndFuelTotal += amt;
    } else if (cat === 'Travel & Commute' || cat === 'Trips & Holidays') {
      travelAndTripsTotal += amt;
    } else if (cat === 'Online Shopping') {
      onlineShoppingTotal += amt;
    } else if (cat === 'Rides (Rapido / Ola)') {
      ridesTotal += amt;
      travelAndTripsTotal += amt;
    }
  }

  return {
    totalSpend,
    count: active.length,
    bikeAndFuelTotal,
    travelAndTripsTotal,
    onlineShoppingTotal,
    ridesTotal,
    latestServiceOdometerKm,
    latestServiceDate,
    byCategory,
  };
}

/**
 * Compute credit card utilization across cards with creditLimit set.
 * @param {Array} creditCardBills
 */
export function computeCreditUtilization(creditCardBills = []) {
  let totalLimit = 0;
  let totalStatement = 0;
  const highUtilizationCards = [];

  for (const bill of creditCardBills) {
    if (bill.deletedAt) continue;
    const limit = Math.max(0, Number(bill.creditLimit) || 0);
    const stmt = Math.max(0, Number(bill.statementAmount) || 0);
    if (limit > 0) {
      totalLimit += limit;
      totalStatement += stmt;
      const pct = (stmt / limit) * 100;
      if (pct >= 30) {
        highUtilizationCards.push({
          id: bill.id,
          cardName: bill.cardName,
          statementAmount: stmt,
          creditLimit: limit,
          utilizationPct: pct,
        });
      }
    }
  }

  return {
    totalLimit,
    totalStatement,
    overallUtilizationPct: totalLimit > 0 ? (totalStatement / totalLimit) * 100 : null,
    highUtilizationCards,
  };
}

/**
 * Exact month-by-month amortization comparison for loan extra prepayment.
 * @param {object} loan
 * @param {number} extraMonthly
 */
export function computeLoanPrepayment(loan, extraMonthly = 0) {
  const principal = computeLoanPrincipalRemaining(loan);
  const annualRate = Math.max(0, Number(loan?.interestRate) || 0);
  const monthlyEmi = Math.max(0, Number(loan?.monthlyEmi) || 0);
  const extra = Math.max(0, Number(extraMonthly) || 0);

  function simulate(payment) {
    if (principal <= 0 || payment <= 0) return { months: 0, interest: 0 };
    const r = annualRate / 100 / 12;
    let bal = principal;
    let months = 0;
    let totalInterest = 0;
    while (bal > 0.5 && months < 600) {
      const interest = bal * r;
      if (payment <= interest && r > 0) {
        return { months: 600, interest: totalInterest };
      }
      totalInterest += interest;
      bal = Math.max(0, bal + interest - payment);
      months += 1;
    }
    return { months, interest: Math.round(totalInterest) };
  }

  const base = simulate(monthlyEmi);
  const prepay = simulate(monthlyEmi + extra);

  return {
    principal,
    annualRate,
    monthlyEmi,
    extraMonthly: extra,
    baseMonths: base.months,
    newMonths: prepay.months,
    monthsSaved: Math.max(0, base.months - prepay.months),
    baseInterest: base.interest,
    newInterest: prepay.interest,
    interestSaved: Math.max(0, base.interest - prepay.interest),
  };
}

/**
 * Customizable Loan Prepayment & Preclosure Analyzer supporting:
 * 1. 'annual_pct': Annual/FY lump-sum part payments capped at % of outstanding (e.g. 25% across 2 FYs) + optional preclosure
 * 2. 'preclose_only': Direct total preclosure analysis (with optional preclosure fee %)
 * 3. 'monthly_and_preclose': Monthly extra prepayment + optional preclosure at target month
 *
 * @param {object} loan
 * @param {object} options
 * @param {Date} [refDate]
 */
export function computeLoanPrepaymentPlan(loan, options = {}, refDate = new Date()) {
  const mode = options.mode || 'monthly_and_preclose';
  const principal = computeLoanPrincipalRemaining(loan, refDate);
  const annualRate = Math.max(0, Number(loan?.interestRate) || 0);
  const monthlyEmi = Math.max(0, Number(loan?.monthlyEmi) || 0);
  const r = annualRate / 100 / 12;

  const extraMonthly = mode === 'monthly_and_preclose' ? Math.max(0, Number(options.extraMonthly) || 0) : 0;
  const annualPartPct = mode === 'annual_pct' ? Math.min(100, Math.max(0, Number(options.annualPartPct) || 0)) : 0;
  const annualPartCount = mode === 'annual_pct' ? Math.min(10, Math.max(0, Math.round(Number(options.annualPartCount) || 0))) : 0;
  const preclosePenaltyPct = Math.max(0, Number(options.preclosePenaltyPct) || 0);
  const targetPrecloseMonth = Math.max(0, Math.round(Number(options.targetPrecloseMonth) || 0));

  // Base schedule (regular EMIs only)
  let baseBal = principal;
  let baseMonths = 0;
  let baseInterest = 0;
  while (baseBal > 0.5 && baseMonths < 600 && monthlyEmi > 0) {
    const interest = baseBal * r;
    if (monthlyEmi <= interest && r > 0) {
      baseMonths = 600;
      break;
    }
    baseInterest += interest;
    baseBal = Math.max(0, baseBal + interest - monthlyEmi);
    baseMonths += 1;
  }
  baseInterest = Math.round(baseInterest);

  const precloseNowTotal = Math.round(principal * (1 + preclosePenaltyPct / 100));
  const precloseNowInterestSaved = Math.max(
    0,
    baseInterest - Math.round(principal * (preclosePenaltyPct / 100))
  );

  // Plan simulation
  let bal = principal;
  let planMonths = 0;
  let planInterest = 0;
  let totalPartPayments = 0;
  let appliedAnnualCount = 0;
  const partPaymentSchedule = [];
  let remainingAtTargetPreclose = principal;

  while (bal > 0.5 && planMonths < 600 && monthlyEmi > 0) {
    planMonths += 1;
    const interest = bal * r;
    planInterest += interest;
    bal = Math.max(0, bal + interest - (monthlyEmi + extraMonthly));

    // Apply annual / FY part-payment every 12 months while under annualPartCount limit
    if (
      mode === 'annual_pct' &&
      annualPartPct > 0 &&
      appliedAnnualCount < annualPartCount &&
      planMonths % 12 === 0 &&
      bal > 0.5
    ) {
      appliedAnnualCount += 1;
      const outstandingBefore = Math.round(bal);
      const partPaymentAmount = Math.round(bal * (annualPartPct / 100));
      bal = Math.max(0, bal - partPaymentAmount);
      totalPartPayments += partPaymentAmount;
      partPaymentSchedule.push({
        yearIndex: appliedAnnualCount,
        monthNumber: planMonths,
        outstandingBefore,
        partPaymentAmount,
        outstandingAfter: Math.round(bal),
      });
    }

    if (targetPrecloseMonth > 0 && planMonths === targetPrecloseMonth) {
      remainingAtTargetPreclose = Math.round(bal);
      break;
    }
  }

  // If preclose_only or targetPrecloseMonth not set for annual_pct after last part payment
  if (mode === 'annual_pct' && targetPrecloseMonth === 0 && partPaymentSchedule.length > 0) {
    remainingAtTargetPreclose = partPaymentSchedule[partPaymentSchedule.length - 1].outstandingAfter;
  } else if (targetPrecloseMonth === 0) {
    remainingAtTargetPreclose = Math.round(bal);
  }

  const penaltyOnTarget =
    targetPrecloseMonth > 0 || mode === 'preclose_only'
      ? Math.round(remainingAtTargetPreclose * (preclosePenaltyPct / 100))
      : 0;
  const precloseAtTargetTotal = remainingAtTargetPreclose + penaltyOnTarget;

  const totalPlanInterestWithFee = Math.round(planInterest) + penaltyOnTarget;

  return {
    mode,
    principal,
    annualRate,
    monthlyEmi,
    baseMonths,
    baseInterest,
    precloseNowTotal,
    precloseNowInterestSaved,
    planMonths: mode === 'preclose_only' ? 0 : planMonths,
    planInterest: mode === 'preclose_only' ? 0 : totalPlanInterestWithFee,
    monthsSaved:
      mode === 'preclose_only' ? baseMonths : Math.max(0, baseMonths - planMonths),
    interestSaved:
      mode === 'preclose_only'
        ? precloseNowInterestSaved
        : Math.max(0, baseInterest - totalPlanInterestWithFee),
    totalPartPayments,
    partPaymentSchedule,
    remainingAtTargetPreclose,
    precloseAtTargetTotal,
  };
}

function addMonthsToYM(refDate, offsetMonths) {
  const dt = new Date(refDate.getFullYear(), refDate.getMonth() + Math.max(0, offsetMonths), 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Normalize active Loans + Gadget/Product EMIs into amortizable debt items for payoff planning.
 */
export function buildActiveDebtItems(loans = [], productEmis = [], refDate = new Date()) {
  const items = [];

  for (const l of loans) {
    if (l?.deletedAt) continue;
    const rem = computeRemainingMonths(
      l.startDate,
      l.tenureMonths,
      l.remainingMonths,
      refDate,
      l.dueDay,
      l.maturityDate
    );
    const principal = computeLoanPrincipalRemaining(l, refDate);
    const emi = Math.max(0, Number(l.monthlyEmi) || 0);
    if (rem <= 0 || principal <= 0 || emi <= 0) continue;
    items.push({
      id: l.id || `loan-${items.length}`,
      name: l.name || 'Loan',
      kind: 'Loan',
      principal: Number(principal),
      interestRate: Math.max(0, Number(l.interestRate) || 0),
      monthlyEmi: emi,
      remainingMonths: rem,
    });
  }

  for (const e of productEmis) {
    if (e?.deletedAt) continue;
    const rem = computeRemainingMonths(e.startDate, e.totalMonths, e.remainingMonths, refDate, e.dueDay);
    const emi = Math.max(0, Number(e.monthlyEmi) || 0);
    if (rem <= 0 || emi <= 0) continue;
    const rate = Math.max(0, Number(e.interestRate) || 0);
    const r = rate / 100 / 12;
    const principal =
      r > 0 ? Math.round(emi * ((1 - Math.pow(1 + r, -rem)) / r)) : Math.round(emi * rem);
    items.push({
      id: e.id || `emi-${items.length}`,
      name: e.productName || 'Gadget EMI',
      kind: 'Gadget EMI',
      principal: Math.max(0, principal),
      interestRate: rate,
      monthlyEmi: emi,
      remainingMonths: rem,
    });
  }

  return items;
}

function simulateMultiDebtStrategy(debtItems, strategy, extraMonthly, refDate) {
  const active = debtItems
    .filter((d) => d.principal > 0 && d.monthlyEmi > 0)
    .map((d) => ({
      ...d,
      bal: Number(d.principal),
      closeMonth: null,
    }));

  if (active.length === 0) {
    return {
      months: 0,
      debtFreeDate: null,
      totalInterest: 0,
      payoffOrder: [],
      milestones: [],
    };
  }

  if (strategy === 'avalanche') {
    active.sort((a, b) => b.interestRate - a.interestRate || a.principal - b.principal);
  } else if (strategy === 'snowball') {
    active.sort((a, b) => a.principal - b.principal || b.interestRate - a.interestRate);
  }

  const totalBaseEmis = active.reduce((s, d) => s + d.monthlyEmi, 0);
  const monthlyBudget =
    strategy === 'regular' ? totalBaseEmis : totalBaseEmis + Math.max(0, Number(extraMonthly) || 0);

  let month = 0;
  let totalInterest = 0;
  const maxMonths = 480;

  while (month < maxMonths && active.some((d) => d.bal > 0.5)) {
    month += 1;
    let remainingBudget = monthlyBudget;

    for (const d of active) {
      if (d.bal <= 0.5) continue;
      const monthlyInt = d.bal * ((d.interestRate || 0) / 100 / 12);
      totalInterest += monthlyInt;
      d.bal += monthlyInt;
    }

    for (const d of active) {
      if (d.bal <= 0.5) continue;
      const minPay = Math.min(d.bal, d.monthlyEmi);
      d.bal -= minPay;
      remainingBudget -= minPay;
    }

    if (strategy !== 'regular' && remainingBudget > 0.01) {
      for (const d of active) {
        if (d.bal <= 0.5 || remainingBudget <= 0.01) continue;
        const extraPay = Math.min(d.bal, remainingBudget);
        d.bal -= extraPay;
        remainingBudget -= extraPay;
      }
    }

    for (const d of active) {
      if (d.bal <= 0.5 && d.closeMonth === null) {
        d.bal = 0;
        d.closeMonth = month;
      }
    }
  }

  for (const d of active) {
    if (d.closeMonth === null) {
      d.closeMonth = month;
    }
  }

  const payoffOrder = [...active]
    .sort((a, b) => a.closeMonth - b.closeMonth || b.interestRate - a.interestRate)
    .map((d) => ({
      id: d.id,
      name: d.name,
      kind: d.kind,
      interestRate: d.interestRate,
      initialPrincipal: Math.round(d.principal),
      monthlyEmi: d.monthlyEmi,
      closeMonth: d.closeMonth,
      closeDate: addMonthsToYM(refDate, d.closeMonth),
    }));

  const byMonthMap = new Map();
  for (const item of payoffOrder) {
    const existing = byMonthMap.get(item.closeMonth) || [];
    existing.push(item);
    byMonthMap.set(item.closeMonth, existing);
  }

  const milestones = [];
  let cumulativeFreed = 0;
  let stage = 0;
  for (const [mNum, closedDebts] of [...byMonthMap.entries()].sort((a, b) => a[0] - b[0])) {
    stage += 1;
    const freedThisStage = closedDebts.reduce((s, d) => s + d.monthlyEmi, 0);
    cumulativeFreed += freedThisStage;
    milestones.push({
      stage,
      monthNumber: mNum,
      date: addMonthsToYM(refDate, mNum),
      closedNames: closedDebts.map((d) => d.name),
      closedKinds: closedDebts.map((d) => d.kind),
      freedThisStage: Math.round(freedThisStage),
      cumulativeFreed: Math.round(cumulativeFreed),
      remainingEmisMonthly: Math.max(0, Math.round(totalBaseEmis - cumulativeFreed)),
    });
  }

  return {
    months: month,
    debtFreeDate: addMonthsToYM(refDate, month),
    totalInterest: Math.round(totalInterest),
    payoffOrder,
    milestones,
  };
}

/**
 * Compare Regular EMI schedule vs Avalanche (highest APR first) & Snowball (smallest balance first)
 * with automatic EMI rollover on debt closure and optional extra monthly payment.
 */
export function computeDebtPayoffComparison(debtItems = [], extraMonthly = 0, refDate = new Date()) {
  const valid = debtItems.filter((d) => d && d.principal > 0 && d.monthlyEmi > 0);
  const totalPrincipal = valid.reduce((s, d) => s + Number(d.principal || 0), 0);
  const totalMonthlyEmis = valid.reduce((s, d) => s + Number(d.monthlyEmi || 0), 0);
  const weightedSum = valid.reduce((s, d) => s + Number(d.principal || 0) * Number(d.interestRate || 0), 0);
  const weightedAvgInterestRate =
    totalPrincipal > 0 ? Number((weightedSum / totalPrincipal).toFixed(2)) : 0;
  const monthlyInterestBurn = Math.round(
    valid.reduce((s, d) => s + Number(d.principal || 0) * ((Number(d.interestRate) || 0) / 100 / 12), 0)
  );
  const monthlyPrincipalReduction = Math.max(0, Math.round(totalMonthlyEmis - monthlyInterestBurn));

  const regular = simulateMultiDebtStrategy(valid, 'regular', 0, refDate);
  const avalancheRaw = simulateMultiDebtStrategy(valid, 'avalanche', extraMonthly, refDate);
  const snowballRaw = simulateMultiDebtStrategy(valid, 'snowball', extraMonthly, refDate);

  return {
    activeCount: valid.length,
    totalPrincipal: Math.round(totalPrincipal),
    totalMonthlyEmis: Math.round(totalMonthlyEmis),
    weightedAvgInterestRate,
    monthlyInterestBurn,
    monthlyPrincipalReduction,
    regular,
    avalanche: {
      ...avalancheRaw,
      monthsSaved: Math.max(0, regular.months - avalancheRaw.months),
      interestSaved: Math.max(0, regular.totalInterest - avalancheRaw.totalInterest),
    },
    snowball: {
      ...snowballRaw,
      monthsSaved: Math.max(0, regular.months - snowballRaw.months),
      interestSaved: Math.max(0, regular.totalInterest - snowballRaw.totalInterest),
    },
  };
}

/**
 * Compute upcoming due dates within windowDays across CC bills, loans, EMIs, rent, premiums, and friends.
 * @param {object} ledger
 * @param {Date} [refDate]
 * @param {number} [windowDays]
 */
export function computeUpcomingDueDates(ledger, refDate = new Date(), windowDays = 15) {
  const today = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());
  const items = [];

  function nextOccurrenceFromDay(dueDay) {
    const day = Math.min(28, Math.max(1, Number(dueDay) || 1));
    let candidate = new Date(today.getFullYear(), today.getMonth(), day);
    if (candidate < today) {
      candidate = new Date(today.getFullYear(), today.getMonth() + 1, day);
    }
    return candidate;
  }

  function pushIfInWindow(item) {
    const due = new Date(item.dueDate + 'T00:00:00');
    if (Number.isNaN(due.getTime())) return;
    const diffDays = Math.round((due.getTime() - today.getTime()) / 86400000);
    if (diffDays >= -2 && diffDays <= windowDays) {
      items.push({ ...item, daysLeft: diffDays });
    }
  }

  for (const bill of ledger?.creditCardBills || []) {
    if (bill.deletedAt || bill.isPaid || !bill.dueDate) continue;
    const yourAmt = Math.max(
      0,
      (Number(bill.statementAmount) || 0) - (Number(bill.friendCoveredAmount) || 0)
    );
    if (yourAmt <= 0) continue;
    pushIfInWindow({
      id: `due-cc-${bill.id}`,
      kind: 'Credit Card',
      title: `${bill.cardName} Bill`,
      amount: yourAmt,
      dueDate: bill.dueDate,
      targetTab: 'liabilities',
    });
  }

  for (const loan of ledger?.loans || []) {
    if (loan.deletedAt) continue;
    if (
      computeRemainingMonths(
        loan.startDate,
        loan.tenureMonths,
        loan.remainingMonths,
        today,
        loan.dueDay,
        loan.maturityDate
      ) <= 0
    )
      continue;
    const d = nextOccurrenceFromDay(loan.dueDay);
    pushIfInWindow({
      id: `due-loan-${loan.id}`,
      kind: 'Loan',
      title: loan.name,
      amount: Number(loan.monthlyEmi) || 0,
      dueDate: d.toISOString().slice(0, 10),
      targetTab: 'liabilities',
    });
  }

  for (const emi of ledger?.productEmis || []) {
    if (emi.deletedAt || emi.paymentSource === 'credit_card') continue;
    if (
      computeRemainingMonths(emi.startDate, emi.totalMonths, emi.remainingMonths, today, emi.dueDay) <= 0
    )
      continue;
    const d = nextOccurrenceFromDay(emi.dueDay);
    pushIfInWindow({
      id: `due-emi-${emi.id}`,
      kind: 'Gadget EMI',
      title: emi.productName,
      amount: Number(emi.monthlyEmi) || 0,
      dueDate: d.toISOString().slice(0, 10),
      targetTab: 'liabilities',
    });
  }

  for (const rent of ledger?.rents || []) {
    if (rent.deletedAt) continue;
    const d = nextOccurrenceFromDay(rent.dueDay);
    pushIfInWindow({
      id: `due-rent-${rent.id}`,
      kind: 'Rent',
      title: rent.label,
      amount: Number(rent.monthlyAmount) || 0,
      dueDate: d.toISOString().slice(0, 10),
      targetTab: 'liabilities',
    });
  }

  for (const rawPrem of ledger?.premiums || []) {
    if (rawPrem.deletedAt) continue;
    const norm = normalizePremiumPolicy(rawPrem, today);
    if (norm.frequency === 'single_one_time') {
      // Only remind 30/15/7 days before expiryDate if Single/One-Time policy is marked renewable
      if (norm.isAutoRenew && norm.expiryDate) {
        const exp = new Date(`${norm.expiryDate}T00:00:00`);
        if (!Number.isNaN(exp.getTime())) {
          const diffDays = Math.round((exp.getTime() - today.getTime()) / 86400000);
          if (diffDays >= 0 && diffDays <= Math.max(windowDays, 30)) {
            items.push({
              id: `due-prem-exp-${norm.id}`,
              kind: 'Insurance',
              title: `${norm.policyName} (Renewal / Expiry)`,
              amount: norm.billedAmount,
              dueDate: norm.expiryDate,
              daysLeft: diffDays,
              targetTab: 'liabilities',
            });
          }
        }
      }
      continue;
    }
    if (!norm.nextDueDate) continue;
    pushIfInWindow({
      id: `due-prem-${norm.id}`,
      kind: 'Insurance',
      title: norm.policyName,
      amount: norm.billedAmount,
      dueDate: norm.nextDueDate,
      targetTab: 'liabilities',
    });
  }

  for (const fr of ledger?.friendTransactions || []) {
    if (fr.deletedAt || fr.status === 'settled' || !fr.dueDate) continue;
    pushIfInWindow({
      id: `due-fr-${fr.id}`,
      kind: 'Friend',
      title: `${fr.friendName} (${fr.direction === 'give' ? 'Get Back' : 'Give Back'})`,
      amount: Number(fr.amount) || 0,
      dueDate: fr.dueDate,
      targetTab: 'friends',
    });
  }

  const currentYm = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  for (const chit of ledger?.chitFunds || []) {
    if (chit.deletedAt) continue;
    const norm = computeChitFundItemSummary(chit, today);
    if (norm.status !== 'Active') continue;
    const dueEntry = (chit.monthlyDues || []).find((d) => d.month === currentYm);
    if (dueEntry?.isPaid) continue;
    const amt = dueEntry && Number(dueEntry.dueAmount) > 0 ? Number(dueEntry.dueAmount) : norm.baseMonthlyShare;
    if (amt <= 0) continue;
    const dueDayNum = Number(String(norm.startDate || '').slice(8, 10)) || 5;
    const d = nextOccurrenceFromDay(dueDayNum);
    pushIfInWindow({
      id: `due-chit-${norm.id}`,
      kind: 'Chit',
      title: `${norm.name} Due`,
      amount: amt,
      dueDate: d.toISOString().slice(0, 10),
      targetTab: 'investments',
    });
  }

  items.sort((a, b) => a.daysLeft - b.daysLeft);
  return items;
}

/**
 * Compute 6-month trend points leading up to refDate.
 * @param {object} ledger
 * @param {Date} [refDate]
 * @param {number} [monthsCount]
 */
export function computeMonthlyTrends(ledger, refDate = new Date(), monthsCount = 6) {
  const profile = ledger?.profile || {};
  const sal = Math.max(0, Number(profile.monthlySalary) || 0);
  const oth = Math.max(0, Number(profile.otherMonthlyIncome) || 0);
  const income = sal + oth > 0 ? sal + oth : Math.max(0, Number(profile.monthlyIncome) || 0);

  const loans = (ledger?.loans || []).filter((x) => !x.deletedAt);
  const productEmis = (ledger?.productEmis || []).filter((x) => !x.deletedAt);
  const creditCardBills = (ledger?.creditCardBills || []).filter((x) => !x.deletedAt);
  const rents = (ledger?.rents || []).filter((x) => !x.deletedAt);
  const premiums = (ledger?.premiums || []).filter((x) => !x.deletedAt);
  const chitFunds = (ledger?.chitFunds || []).filter((x) => !x.deletedAt);
  const investments = (ledger?.investments || []).filter((x) => !x.deletedAt);
  const qcOrders = (ledger?.quickCommerceOrders || []).filter((x) => !x.deletedAt);
  const otherExps = (ledger?.otherExpenses || []).filter((x) => !x.deletedAt);

  const sips = investments.reduce((s, inv) => s + Math.max(0, Number(inv.monthlySip) || 0), 0);
  const rentSum = rents.reduce((s, r) => s + Math.max(0, Number(r.monthlyAmount) || 0), 0);
  const premMonthlyOnly = premiums
    .map((p) => normalizePremiumPolicy(p, refDate))
    .filter((p) => p.frequency === 'monthly' && p.policyStatus !== 'Expired')
    .reduce((s, p) => s + p.monthlyCashOutflow, 0);

  const points = [];
  for (let i = monthsCount - 1; i >= 0; i -= 1) {
    const dt = new Date(refDate.getFullYear(), refDate.getMonth() - i, 15);
    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const monthKey = `${yyyy}-${mm}`;
    const label = dt.toLocaleString('en-US', { month: 'short' });

    const loansForMonth = loans
      .filter((l) => {
        if (l.startDate && l.startDate > monthKey) return false;
        return computeRemainingMonths(l.startDate, l.tenureMonths, l.remainingMonths, dt, l.dueDay, l.maturityDate) > 0;
      })
      .reduce((s, l) => s + Math.max(0, Number(l.monthlyEmi) || 0), 0);

    const emisForMonth = productEmis
      .filter((e) => {
        if (e.startDate && e.startDate > monthKey) return false;
        return computeRemainingMonths(e.startDate, e.totalMonths, e.remainingMonths, dt) > 0;
      })
      .reduce((s, e) => s + Math.max(0, Number(e.monthlyEmi) || 0), 0);

    const chitsMonth = chitFunds.reduce((sum, chit) => {
      const startYm = String(chit.startDate || '').slice(0, 7);
      const endDate = chit.endDate || computeChitEndDate(chit.startDate, chit.tenureMonths);
      const endYm = String(endDate || '').slice(0, 7);
      if (startYm && monthKey < startYm) return sum;
      if (endYm && monthKey > endYm) return sum;
      const dueRow = (chit.monthlyDues || []).find((d) => String(d?.month || '') === monthKey);
      if (dueRow && Number(dueRow.dueAmount) > 0) return sum + Number(dueRow.dueAmount);
      return sum;
    }, 0);

    const monthBills = creditCardBills.filter((b) => {
      const bm = String(b.billingMonth || b.dueDate || '').slice(0, 7);
      return bm === monthKey && (Number(b.statementAmount) || 0) > 0;
    });
    const monthBillDedup = computeDeduplication(productEmis, monthBills);
    const monthBillsRaw = monthBills.reduce(
      (s, b) =>
        s +
        Math.max(
          0,
          (Number(b.statementAmount) || 0) -
            Math.min(Number(b.statementAmount) || 0, Math.max(0, Number(b.friendCoveredAmount) || 0))
        ),
      0
    );
    const ccBillsMonth = Math.max(0, Math.round(monthBillsRaw - monthBillDedup.totalDeduplicated));

    const liabilities = Math.round(loansForMonth + emisForMonth + rentSum + premMonthlyOnly + chitsMonth);

    const foodDelivery = computeQuickCommerceSummary(qcOrders, monthKey).totalSpend;
    const otherExpenses = computeOtherExpensesSummary(otherExps, monthKey).totalSpend;
    const variableExpenses = Math.round(foodDelivery + otherExpenses);
    const totalMonthlyOutflow = Math.round(liabilities + variableExpenses + ccBillsMonth + sips);
    const surplus = Math.round(income - liabilities - variableExpenses - sips);

    points.push({
      month: monthKey,
      label,
      income: Math.round(income),
      liabilities,
      foodDelivery: Math.round(foodDelivery),
      otherExpenses: Math.round(otherExpenses),
      chitsMonth: Math.round(chitsMonth),
      ccBillsMonth,
      variableExpenses,
      totalMonthlyOutflow,
      sips: Math.round(sips),
      surplus,
    });
  }

  return points;
}

/**
 * Summarize Give & Get Back money with friends, including per-friend netting.
 * @param {Array} transactions
 */
export function computeFriendLedgerSummary(transactions = []) {
  let totalToGetBack = 0;
  let totalToGiveBack = 0;
  let pendingCount = 0;
  let settledCount = 0;
  const friendMap = new Map();

  for (const tx of transactions) {
    if (tx.status === 'settled') {
      settledCount += 1;
      continue;
    }
    pendingCount += 1;
    const amt = Math.max(0, Number(tx.amount) || 0);
    const rawName = String(tx.friendName || 'Friend').trim() || 'Friend';
    const key = rawName.toLowerCase();

    if (!friendMap.has(key)) {
      friendMap.set(key, {
        friendName: rawName,
        toGetBack: 0,
        toGiveBack: 0,
        netBalance: 0,
        pendingCount: 0,
      });
    }
    const row = friendMap.get(key);
    row.pendingCount += 1;

    if (tx.direction === 'owe') {
      totalToGiveBack += amt;
      row.toGiveBack += amt;
    } else {
      totalToGetBack += amt;
      row.toGetBack += amt;
    }
    row.netBalance = row.toGetBack - row.toGiveBack;
  }

  const byFriend = Array.from(friendMap.values()).sort(
    (a, b) => Math.abs(b.netBalance) - Math.abs(a.netBalance)
  );
  const netToGetBack = byFriend.reduce(
    (s, f) => s + (f.netBalance > 0 ? f.netBalance : 0),
    0
  );
  const netToGiveBack = byFriend.reduce(
    (s, f) => s + (f.netBalance < 0 ? Math.abs(f.netBalance) : 0),
    0
  );

  return {
    totalToGetBack,
    totalToGiveBack,
    netToGetBack,
    netToGiveBack,
    netFriendBalance: totalToGetBack - totalToGiveBack,
    pendingCount,
    settledCount,
    byFriend,
  };
}

export function computeAccountLiquidBreakdown(acc, refDate = new Date()) {
  const balance = Math.max(0, Number(acc?.balance) || 0);
  const interestRate = Math.max(0, Number(acc?.interestRate) || 0);
  const bucketType = acc?.bucketType || 'Bank Savings';
  const freq =
    acc?.interestCreditFreq ||
    (bucketType === 'High-Yield App' ? 'daily' : bucketType === 'PF Account' ? 'annual' : 'monthly');

  const annualInterest = Math.round(balance * (interestRate / 100));
  const freqDivisor =
    freq === 'daily' ? 365 : freq === 'weekly' ? 52 : freq === 'quarterly' ? 4 : freq === 'annual' ? 1 : 12;
  const periodicInterest = Number(((balance * (interestRate / 100)) / freqDivisor).toFixed(2));

  let liquidAvailable = balance;
  let lockedAmount = 0;
  let ruleLabel = '100% Instant Liquid';
  let nextEligibleDate;

  if (bucketType === 'PF Account') {
    const pfFreq = acc?.pfWithdrawFrequency || 'once_yearly';
    const maxPct = Math.min(
      100,
      Math.max(0, Number(acc?.pfMaxWithdrawPct !== undefined ? acc.pfMaxWithdrawPct : 75))
    );
    if (pfFreq === 'retirement_only') {
      liquidAvailable = 0;
      lockedAmount = balance;
      ruleLabel = 'Locked until exit / retirement';
    } else {
      const cooldownDays = pfFreq === 'once_2_years' ? 730 : 365;
      let inCooldown = false;
      if (acc?.pfLastWithdrawalDate && /^\d{4}-\d{2}-\d{2}/.test(acc.pfLastWithdrawalDate)) {
        const lastMs = Date.parse(`${acc.pfLastWithdrawalDate.slice(0, 10)}T00:00:00Z`);
        if (!Number.isNaN(lastMs)) {
          const nextMs = lastMs + cooldownDays * 86400000;
          if (refDate.getTime() < nextMs) {
            inCooldown = true;
            nextEligibleDate = new Date(nextMs).toISOString().slice(0, 10);
          }
        }
      }
      if (inCooldown) {
        liquidAvailable = 0;
        lockedAmount = balance;
        ruleLabel = `Cooldown until ${nextEligibleDate} (0% liquid)`;
      } else {
        liquidAvailable = Math.round((balance * maxPct) / 100);
        lockedAmount = Math.max(0, balance - liquidAvailable);
        ruleLabel = `${maxPct}% withdrawable (${pfFreq === 'once_2_years' ? 'once / 2 yrs' : 'once / yr'})`;
      }
    }
  } else if (bucketType === 'High-Yield App') {
    const instantPct = Math.min(
      100,
      Math.max(0, Number(acc?.instantWithdrawPct !== undefined ? acc.instantWithdrawPct : 90))
    );
    liquidAvailable = Math.round((balance * instantPct) / 100);
    lockedAmount = Math.max(0, balance - liquidAvailable);
    ruleLabel = `${instantPct}% instant · ${100 - instantPct}% payout hold`;
  }

  return {
    id: acc?.id || '',
    accountName: acc?.accountName || 'Account',
    bucketType,
    balance,
    liquidAvailable,
    lockedAmount,
    ruleLabel,
    nextEligibleDate,
    interestRate,
    interestCreditFreq: freq,
    periodicInterest,
    annualInterest,
  };
}

export function computeEndowmentWealthSummary(premiums = [], refDate = new Date()) {
  const policies = [];
  let endowmentAccruedValue = 0;
  let endowmentProjectedPayout = 0;

  for (const p of premiums) {
    if (p?.deletedAt || p?.category !== 'Endowment/ULIP') continue;
    const expectedPayoutAmount = Math.max(0, Number(p.expectedPayoutAmount) || 0);
    const hasDates = Boolean(p.startDate || p.payoutDate || expectedPayoutAmount > 0);
    if (!hasDates) continue;

    const monthlyEq = toMonthlyPremium(p.amount, p.frequency);
    let elapsedMonths = 0;
    if (p.startDate && /^\d{4}-\d{2}/.test(p.startDate)) {
      const startMs = Date.parse(`${p.startDate.slice(0, 10)}T00:00:00Z`);
      if (!Number.isNaN(startMs) && refDate.getTime() > startMs) {
        elapsedMonths = Math.max(0, Math.floor((refDate.getTime() - startMs) / (30.4375 * 86400000)));
      }
    }
    const contributionsPaid = Math.round(monthlyEq * elapsedMonths);

    let yearsRemaining = 0;
    let timeProgress = 0;
    if (p.payoutDate && /^\d{4}-\d{2}/.test(p.payoutDate)) {
      const payMs = Date.parse(`${p.payoutDate.slice(0, 10)}T00:00:00Z`);
      if (!Number.isNaN(payMs)) {
        yearsRemaining = Math.max(0, Number(((payMs - refDate.getTime()) / (365.25 * 86400000)).toFixed(1)));
        if (p.startDate && /^\d{4}-\d{2}/.test(p.startDate)) {
          const startMs = Date.parse(`${p.startDate.slice(0, 10)}T00:00:00Z`);
          if (!Number.isNaN(startMs) && payMs > startMs) {
            timeProgress = Math.min(1, Math.max(0.05, (refDate.getTime() - startMs) / (payMs - startMs)));
          }
        }
      }
    }

    let accruedValue = contributionsPaid;
    if (expectedPayoutAmount > 0) {
      if (timeProgress > 0) {
        accruedValue = Math.min(
          expectedPayoutAmount,
          Math.max(contributionsPaid, Math.round(expectedPayoutAmount * timeProgress * 0.78))
        );
      } else {
        accruedValue = Math.min(expectedPayoutAmount, contributionsPaid);
      }
    }

    endowmentAccruedValue += accruedValue;
    endowmentProjectedPayout += expectedPayoutAmount;
    policies.push({
      id: p.id,
      policyName: p.policyName,
      startDate: p.startDate,
      payoutDate: p.payoutDate,
      contributionsPaid,
      accruedValue,
      expectedPayoutAmount,
      yearsRemaining,
    });
  }

  return { endowmentAccruedValue, endowmentProjectedPayout, policies };
}

export const GRAMS_PER_POUN = 8;
export const TROY_OZ_TO_GRAMS = 31.1034768;
export const METAL_PURITY_FACTORS = {
  '24K': 1,
  '22K': 22 / 24,
  '18K': 18 / 24,
  '14K': 14 / 24,
  '999': 1,
  '925': 0.925,
  '950': 0.95,
  custom: 1,
};

export function computeMetalPurityFactor(purity) {
  return METAL_PURITY_FACTORS[purity] ?? 1;
}

/**
 * Compute normalized sub-task progress supporting cross-unit Gold (e.g. target 6 poun, saved 0.4015 grams),
 * currency ₹, counts, and legacy labels.
 */
export function computeSubTaskProgress(st, wealthGoldGrams = 0) {
  const isWeight =
    st?.criteria === 'poun' ||
    st?.criteria === 'grams' ||
    st?.targetUnit === 'poun' ||
    st?.targetUnit === 'grams' ||
    st?.savedUnit === 'poun' ||
    st?.savedUnit === 'grams';

  if (isWeight) {
    const tgtRaw = Number(st?.targetValue) || 0;
    const tgtGrams = (st?.targetUnit || st?.criteria) === 'poun' ? tgtRaw * GRAMS_PER_POUN : tgtRaw;
    const savRaw = Number(st?.savedValue) || 0;
    const manualGrams =
      (st?.savedUnit || st?.criteria || 'grams') === 'poun' ? savRaw * GRAMS_PER_POUN : savRaw;
    const effectiveGrams =
      manualGrams + (st?.linkWealthGold ? Math.max(0, Number(wealthGoldGrams) || 0) : 0);

    const pct = st?.completed
      ? 100
      : tgtGrams > 0
      ? Math.min(100, (effectiveGrams / tgtGrams) * 100)
      : 0;
    const remGrams = Math.max(0, tgtGrams - effectiveGrams);
    const savedDisplay =
      effectiveGrams > 0
        ? `${effectiveGrams.toFixed(4)} g (${(effectiveGrams / GRAMS_PER_POUN).toFixed(3)} poun)`
        : '0.0000 g';
    const targetDisplay =
      tgtGrams > 0
        ? (st?.targetUnit || st?.criteria) === 'poun'
          ? `${tgtRaw} poun (${tgtGrams.toFixed(2)} g)`
          : `${tgtGrams.toFixed(4)} g`
        : st?.targetQtyLabel || 'Goal';
    const remainingDisplay =
      remGrams > 0
        ? `${remGrams.toFixed(4)} g (${(remGrams / GRAMS_PER_POUN).toFixed(3)} poun) left`
        : 'Target reached';
    return { pct, savedDisplay, targetDisplay, remainingDisplay };
  }

  const tgtVal = Number(st?.targetValue ?? st?.targetAmount) || 0;
  const savVal = Number(st?.savedValue ?? st?.savedAmount) || 0;
  if (tgtVal > 0) {
    const pct = st?.completed ? 100 : Math.min(100, (savVal / tgtVal) * 100);
    const isCur = st?.criteria === 'currency' || st?.targetUnit === '₹' || Boolean(st?.targetAmount);
    const unit = isCur ? '' : ` ${st?.targetUnit || 'units'}`;
    const savedDisplay = isCur ? formatINR(savVal) : `${savVal}${unit}`;
    const targetDisplay = isCur ? formatINR(tgtVal) : `${tgtVal}${unit}`;
    const rem = Math.max(0, tgtVal - savVal);
    const remainingDisplay =
      rem > 0 ? (isCur ? `${formatINR(rem)} left` : `${rem}${unit} left`) : 'Target reached';
    return { pct, savedDisplay, targetDisplay, remainingDisplay };
  }

  return {
    pct: st?.completed ? 100 : 0,
    savedDisplay: st?.savedQtyLabel || (st?.completed ? 'Done' : 'Pending'),
    targetDisplay: st?.targetQtyLabel || 'Task',
    remainingDisplay: st?.completed ? 'Completed' : 'In progress',
  };
}

export function computeGoalsSummary(goals = [], wealthGoldGrams = 0, wealthGoldValue = 0) {
  const active = (goals || []).filter((g) => !g?.deletedAt);
  let activeCount = 0;
  let completedCount = 0;
  let totalTarget = 0;
  let totalSaved = 0;
  let subTasksTotal = 0;
  let subTasksDone = 0;

  for (const g of active) {
    const tgt = Math.max(0, Number(g.targetAmount) || 0);
    const baseSav = Math.max(0, Number(g.savedAmount) || 0);
    const tasks = Array.isArray(g.subTasks) ? g.subTasks : [];
    const hasLinkedGold = tasks.some((t) => Boolean(t?.linkWealthGold));
    const sav =
      hasLinkedGold && wealthGoldGrams > 0 && wealthGoldValue > 0
        ? Math.min(tgt > 0 ? tgt : Infinity, Math.round(baseSav + wealthGoldValue))
        : baseSav;

    totalTarget += tgt;
    totalSaved += sav;

    subTasksTotal += tasks.length;
    subTasksDone += tasks.filter((t) => Boolean(t.completed)).length;

    const done = g.status === 'completed' || (tgt > 0 && sav >= tgt && tasks.every((t) => t.completed));
    if (done) completedCount += 1;
    else activeCount += 1;
  }

  const overallPct = totalTarget > 0 ? Math.min(100, (totalSaved / totalTarget) * 100) : 0;
  return {
    activeCount,
    completedCount,
    totalTarget,
    totalSaved,
    overallPct,
    subTasksTotal,
    subTasksDone,
  };
}

/**
 * Calculate auto-derived Chit end date (Start Date + (tenureMonths - 1) months), clamping day cleanly.
 */
export function computeChitEndDate(startDate, tenureMonths = 20) {
  const tenure = Math.max(1, Number(tenureMonths) || 20);
  if (!startDate || !/^\d{4}-\d{2}/.test(String(startDate))) return '';
  const parts = String(startDate).slice(0, 10).split('-');
  const y = Number(parts[0]);
  const m = Number(parts[1]); // 1-12
  const d = Number(parts[2]) || 1;
  if (!y || !m) return '';
  const totalMonthsFromZero = y * 12 + (m - 1) + (tenure - 1);
  const endY = Math.floor(totalMonthsFromZero / 12);
  const endM = (totalMonthsFromZero % 12) + 1;
  const maxDays = new Date(Date.UTC(endY, endM, 0)).getUTCDate();
  const clampedD = Math.min(d, maxDays);
  return `${endY}-${String(endM).padStart(2, '0')}-${String(clampedD).padStart(2, '0')}`;
}

/**
 * Summarize an Auction / Company Chit Fund: sums ALL entered monthly dues through the end
 * regardless of prize receipt status, computes Profit % against receivedAmount, and strictly
 * excludes past / already-taken chits from Liquid / Available Cash.
 */
export function computeChitFundItemSummary(chit, refDate = new Date()) {
  const chitAmount = Math.max(0, Number(chit?.chitAmount) || 0);
  const tenureMonths = Math.max(1, Number(chit?.tenureMonths) || 20);
  const baseMonthlyShare = Math.round(chitAmount / tenureMonths);
  const refIso = `${refDate.getFullYear()}-${String(refDate.getMonth() + 1).padStart(2, '0')}-${String(
    refDate.getDate()
  ).padStart(2, '0')}`;
  const startDate =
    chit?.startDate && /^\d{4}-\d{2}-\d{2}/.test(String(chit.startDate))
      ? String(chit.startDate).slice(0, 10)
      : refIso;
  const endDate =
    chit?.endDate && /^\d{4}-\d{2}-\d{2}/.test(String(chit.endDate))
      ? String(chit.endDate).slice(0, 10)
      : computeChitEndDate(startDate, tenureMonths);

  const duesList = Array.isArray(chit?.monthlyDues) ? chit.monthlyDues : [];
  let totalPaidDues = 0;
  let enteredMonthsCount = 0;
  for (const row of duesList) {
    const val = Math.max(0, Number(row?.dueAmount) || 0);
    if (val > 0) {
      totalPaidDues += val;
      enteredMonthsCount += 1;
    }
  }
  totalPaidDues = Number(totalPaidDues.toFixed(2));

  const [sY, sM] = startDate.split('-').map(Number);
  const monthDiff = (refDate.getFullYear() - sY) * 12 + (refDate.getMonth() + 1 - sM);
  const elapsedMonths = monthDiff < 0 ? 0 : Math.min(tenureMonths, monthDiff + 1);
  const remainingMonths = Math.max(0, tenureMonths - elapsedMonths);

  let status = 'Active';
  if (startDate > refIso) {
    status = 'Upcoming';
  } else if (remainingMonths === 0 && (refIso > endDate || enteredMonthsCount >= tenureMonths)) {
    status = 'Completed';
  }

  const alreadyReceived = Boolean(chit?.alreadyReceived);
  const receivedAmount = alreadyReceived ? Math.max(0, Number(chit?.receivedAmount) || 0) : 0;
  const profitAmount =
    alreadyReceived && totalPaidDues > 0 ? Math.round(receivedAmount - totalPaidDues) : 0;
  const profitPct =
    alreadyReceived && totalPaidDues > 0
      ? Number((((receivedAmount - totalPaidDues) / totalPaidDues) * 100).toFixed(2))
      : 0;
  const avgMonthlyDue =
    enteredMonthsCount > 0 ? Math.round(totalPaidDues / enteredMonthsCount) : baseMonthlyShare;
  const dividendSavedSoFar = Math.round(baseMonthlyShare * enteredMonthsCount - totalPaidDues);

  // Running total of dues is strictly used to evaluate Profit/Loss vs receivedAmount (never inflates Available Cash).
  // Meanwhile active chits count as a monthly liability until endDate.
  const refYm = refIso.slice(0, 7);
  const startYm = startDate.slice(0, 7);
  const endYm = endDate.slice(0, 7);
  let currentMonthlyDue = 0;
  if (status !== 'Completed' && refYm >= startYm && refYm <= endYm) {
    const matchedThisMonth = duesList.find(
      (d) => String(d?.month || '') === refYm && Number(d?.dueAmount) > 0
    );
    if (matchedThisMonth) {
      currentMonthlyDue = Math.max(0, Number(matchedThisMonth.dueAmount) || 0);
    } else {
      const enteredSorted = duesList
        .filter((d) => Number(d?.dueAmount) > 0)
        .sort((a, b) => Number(b?.monthIndex || 0) - Number(a?.monthIndex || 0));
      currentMonthlyDue =
        enteredSorted.length > 0
          ? Math.max(0, Number(enteredSorted[0].dueAmount) || 0)
          : baseMonthlyShare;
    }
  }

  return {
    id: chit?.id || '',
    name: chit?.name || 'Chit Fund',
    chitAmount,
    startDate,
    endDate,
    tenureMonths,
    baseMonthlyShare,
    elapsedMonths,
    remainingMonths,
    enteredMonthsCount,
    totalPaidDues,
    avgMonthlyDue,
    dividendSavedSoFar,
    alreadyReceived,
    receivedAmount,
    currentMonthlyDue: Number(currentMonthlyDue.toFixed(2)),
    includeInAvailableCash: false,
    availableCashContribution: 0,
    profitAmount,
    profitPct,
    status,
  };
}

export function computeChitsSummary(chitFunds = [], refDate = new Date()) {
  const activeRaw = (chitFunds || []).filter((c) => !c?.deletedAt);
  const items = activeRaw.map((c) => computeChitFundItemSummary(c, refDate));
  let activeCount = 0;
  let completedCount = 0;
  let totalChitFaceValue = 0;
  let totalPaidDues = 0;
  let totalReceivedAmount = 0;
  let chitsMonthly = 0;
  let totalProfitAmount = 0;
  let profitDuesDenominator = 0;

  for (const it of items) {
    if (it.status === 'Completed') completedCount += 1;
    else {
      activeCount += 1;
      totalChitFaceValue += it.chitAmount;
    }
    totalPaidDues += it.totalPaidDues;
    chitsMonthly += it.currentMonthlyDue;
    if (it.alreadyReceived && it.receivedAmount > 0) {
      totalReceivedAmount += it.receivedAmount;
      totalProfitAmount += it.profitAmount;
      profitDuesDenominator += it.totalPaidDues;
    }
  }

  const overallProfitPct =
    profitDuesDenominator > 0
      ? Number((((totalReceivedAmount - profitDuesDenominator) / profitDuesDenominator) * 100).toFixed(2))
      : 0;

  return {
    activeCount,
    completedCount,
    totalChitFaceValue: Math.round(totalChitFaceValue),
    totalPaidDues: Math.round(totalPaidDues),
    totalReceivedAmount: Math.round(totalReceivedAmount),
    chitsMonthly: Math.round(chitsMonthly),
    chitAvailableCash: 0,
    totalProfitAmount: Math.round(totalProfitAmount),
    overallProfitPct,
    items,
  };
}

/**
 * Full financial report, stability score (0-100), and tailored suggestions/tips.
 * @param {object} ledger
 * @param {object} [options]
 */
export function computeFinancialReport(ledger, options = {}) {
  const profile = ledger?.profile || {};
  const loans = (ledger?.loans || []).filter((x) => !x.deletedAt);
  const productEmis = (ledger?.productEmis || []).filter((x) => !x.deletedAt);
  const creditCardBills = (ledger?.creditCardBills || []).filter((x) => !x.deletedAt);
  const rents = (ledger?.rents || []).filter((x) => !x.deletedAt);
  const premiums = (ledger?.premiums || []).filter((x) => !x.deletedAt);
  const savingsAccounts = (ledger?.savingsAccounts || []).filter((x) => !x.deletedAt);
  const investments = (ledger?.investments || []).filter((x) => !x.deletedAt);
  const chitFunds = (ledger?.chitFunds || []).filter((x) => !x.deletedAt);
  const goals = (ledger?.goals || []).filter((x) => !x.deletedAt);
  const quickCommerceOrders = (ledger?.quickCommerceOrders || []).filter((x) => !x.deletedAt);
  const otherExpensesList = (ledger?.otherExpenses || []).filter((x) => !x.deletedAt);
  const friendTransactions = (ledger?.friendTransactions || []).filter((x) => !x.deletedAt);

  const monthlySalary = Math.max(0, Number(profile.monthlySalary) || 0);
  const otherMonthlyIncome = Math.max(0, Number(profile.otherMonthlyIncome) || 0);
  const salaryTotal = monthlySalary + otherMonthlyIncome;
  const monthlyIncome = salaryTotal > 0 ? salaryTotal : Math.max(0, Number(profile.monthlyIncome) || 0);
  const effectiveSalary = monthlySalary > 0 ? monthlySalary : monthlyIncome;
  const salaryCreditDay = Number(profile.salaryCreditDay) || 1;

  // Determine active month for expenses (either passed, or latest month in data, or current YYYY-MM)
  let activeMonth = options.month;
  if (!activeMonth) {
    const months = [...quickCommerceOrders, ...otherExpensesList]
      .map((o) => String(o.date || '').slice(0, 7))
      .filter((m) => /^\d{4}-\d{2}$/.test(m))
      .sort();
    activeMonth = months.length > 0 ? months[months.length - 1] : new Date().toISOString().slice(0, 7);
  }

  // 1. Liabilities
  const nowRef = new Date();
  const activeLoans = loans.filter(
    (l) => computeRemainingMonths(l.startDate, l.tenureMonths, l.remainingMonths, nowRef, l.dueDay, l.maturityDate) > 0
  );
  const loansMonthly = activeLoans.reduce((s, l) => s + Math.max(0, Number(l.monthlyEmi) || 0), 0);
  const totalLoanPrincipal = activeLoans.reduce(
    (s, l) => s + computeLoanPrincipalRemaining(l, nowRef),
    0
  );

  const activeProductEmis = productEmis.filter(
    (e) => computeRemainingMonths(e.startDate, e.totalMonths, e.remainingMonths, nowRef, e.dueDay) > 0
  );
  const productEmisMonthly = activeProductEmis.reduce(
    (s, e) => s + Math.max(0, Number(e.monthlyEmi) || 0),
    0
  );

  const maxLoanMonths = activeLoans.reduce(
    (mx, l) =>
      Math.max(mx, computeRemainingMonths(l.startDate, l.tenureMonths, l.remainingMonths, nowRef, l.dueDay, l.maturityDate)),
    0
  );
  const maxEmiMonths = activeProductEmis.reduce(
    (mx, e) => Math.max(mx, computeRemainingMonths(e.startDate, e.totalMonths, e.remainingMonths, nowRef, e.dueDay)),
    0
  );
  const debtFreeMonths = Math.max(maxLoanMonths, maxEmiMonths);
  let debtFreeDate = null;
  if (debtFreeMonths > 0) {
    const dfDt = new Date(nowRef.getFullYear(), nowRef.getMonth() + debtFreeMonths, 1);
    debtFreeDate = `${dfDt.getFullYear()}-${String(dfDt.getMonth() + 1).padStart(2, '0')}`;
  }

  const activeDebtItems = buildActiveDebtItems(loans, productEmis, nowRef);
  const debtPayoffComparison = computeDebtPayoffComparison(activeDebtItems, 0, nowRef);

  const activeCycleCcBills = selectActiveCycleBills(creditCardBills);
  const unpaidCycleCcBills = activeCycleCcBills.filter((b) => !b.isPaid);
  const ccBillsTotal = activeCycleCcBills.reduce(
    (s, b) => s + Math.max(0, Number(b.statementAmount) || 0),
    0
  );
  const ccFriendCoveredTotal = activeCycleCcBills.reduce(
    (s, b) =>
      s + Math.min(Math.max(0, Number(b.statementAmount) || 0), Math.max(0, Number(b.friendCoveredAmount) || 0)),
    0
  );
  const ccBillsYourTotal = Math.max(0, ccBillsTotal - ccFriendCoveredTotal);
  const ccBillsUnpaid = unpaidCycleCcBills.reduce(
    (s, b) =>
      s + Math.max(0, (Number(b.statementAmount) || 0) - (Number(b.friendCoveredAmount) || 0)),
    0
  );

  const rentMonthly = rents.reduce((s, r) => s + Math.max(0, Number(r.monthlyAmount) || 0), 0);
  const totalSecurityDeposits = rents.reduce(
    (s, r) => s + Math.max(0, Number(r.securityDeposit) || 0),
    0
  );
  const normalizedPolicies = premiums.map((p) => normalizePremiumPolicy(p, nowRef));
  const premiumsMonthly = normalizedPolicies.reduce((s, p) => s + p.monthlyCashOutflow, 0);
  const insuranceMonthlyOnly = normalizedPolicies
    .filter((p) => p.frequency === 'monthly' && p.policyStatus !== 'Expired')
    .reduce((s, p) => s + p.monthlyCashOutflow, 0);
  const insurancePeriodicMonthlyEq = Math.max(0, Math.round(premiumsMonthly - insuranceMonthlyOnly));
  const amortizedInsuranceAnnualTotal = Math.round(
    normalizedPolicies.reduce((s, p) => s + p.amortizedAnnualCost, 0)
  );
  const chitSummary = computeChitsSummary(chitFunds, nowRef);
  const chitsMonthly = chitSummary.chitsMonthly;

  // Paid bills already cleared for this cycle — exclude paid CC bills from unpaid monthly burden
  const deduplication = computeDeduplication(productEmis, unpaidCycleCcBills);
  const unpaidCcNet = Math.max(0, Math.round(ccBillsUnpaid - deduplication.totalDeduplicated));
  const recurringMonthlyLiabilities = Math.round(
    loansMonthly + productEmisMonthly + rentMonthly + chitsMonthly + insuranceMonthlyOnly
  );

  const grossMonthlyLiabilities =
    loansMonthly + productEmisMonthly + ccBillsUnpaid + rentMonthly + premiumsMonthly + chitsMonthly;
  const netMonthlyLiabilities = Math.max(
    0,
    grossMonthlyLiabilities - deduplication.totalDeduplicated
  );

  // 2. Savings & Investments (incl. PF limits, 90% High-Yield Apps & Endowment Wealth)
  const accountBreakdowns = savingsAccounts.map((a) => computeAccountLiquidBreakdown(a, nowRef));
  const totalLiquidFromAccounts = accountBreakdowns.reduce((s, a) => s + a.liquidAvailable, 0);
  const totalLockedSavings = accountBreakdowns.reduce((s, a) => s + a.lockedAmount, 0);
  const pfLockedTotal = accountBreakdowns
    .filter((a) => a.bucketType === 'PF Account')
    .reduce((s, a) => s + a.lockedAmount, 0);
  const holdLockedTotal = accountBreakdowns
    .filter((a) => a.bucketType === 'High-Yield App')
    .reduce((s, a) => s + a.lockedAmount, 0);
  const earliestUnlockDate =
    accountBreakdowns
      .filter((a) => a.lockedAmount > 0 && a.nextEligibleDate)
      .map((a) => a.nextEligibleDate)
      .sort()[0] || null;
  const monthlySavingsContribution = savingsAccounts.reduce(
    (s, a) => s + Math.max(0, Number(a.monthlyContribution) || 0),
    0
  );
  const totalLiquidSavings =
    savingsAccounts.length > 0
      ? totalLiquidFromAccounts
      : Math.max(0, Number(profile.liquidSavings) || 0);
  const totalSavingsBalance = totalLiquidSavings + totalLockedSavings;

  const endowmentSummary = computeEndowmentWealthSummary(premiums, nowRef);

  const liveRates = options?.metalRates || null;
  const resolveInvValue = (inv) => {
    const grams = Math.max(0, Number(inv.metalGrams) || 0);
    if (liveRates && inv.useLiveMetalPrice !== false && grams > 0) {
      const mType =
        inv.metalType ||
        (inv.category === 'Silver & Other Metals'
          ? 'silver'
          : inv.category === 'Gold / SGB'
          ? 'gold'
          : null);
      if (mType === 'gold' && liveRates.gold24kPerGram > 0) {
        return Number((grams * liveRates.gold24kPerGram * computeMetalPurityFactor(inv.metalPurity || '24K')).toFixed(2));
      }
      if (mType === 'silver' && liveRates.silver999PerGram > 0) {
        return Number((grams * liveRates.silver999PerGram * computeMetalPurityFactor(inv.metalPurity || '999')).toFixed(2));
      }
      if (mType === 'platinum' && liveRates.platinum999PerGram > 0) {
        return Number((grams * liveRates.platinum999PerGram * computeMetalPurityFactor(inv.metalPurity || '950')).toFixed(2));
      }
    }
    return Math.max(0, Number(inv.currentValue) || 0);
  };

  let goldTotalGrams = 0;
  let goldTotalValue = 0;
  let silverTotalGrams = 0;
  let platinumTotalGrams = 0;
  for (const inv of investments) {
    const grams = Math.max(0, Number(inv.metalGrams) || 0);
    if (inv.metalType === 'gold' || (!inv.metalType && inv.category === 'Gold / SGB')) {
      if (grams > 0) goldTotalGrams += grams;
      goldTotalValue += resolveInvValue(inv);
    } else if (inv.metalType === 'silver') {
      if (grams > 0) silverTotalGrams += grams;
    } else if (inv.metalType === 'platinum') {
      if (grams > 0) platinumTotalGrams += grams;
    }
  }
  goldTotalGrams = Number(goldTotalGrams.toFixed(4));
  const goldTotalPoun = Number((goldTotalGrams / GRAMS_PER_POUN).toFixed(4));
  silverTotalGrams = Number(silverTotalGrams.toFixed(4));
  platinumTotalGrams = Number(platinumTotalGrams.toFixed(4));

  const totalInvested = investments.reduce(
    (s, inv) => s + Math.max(0, Number(inv.investedAmount) || 0),
    0
  );
  const directPortfolioValue = investments.reduce(
    (s, inv) => s + resolveInvValue(inv),
    0
  );
  const totalPortfolioValue = directPortfolioValue + endowmentSummary.endowmentAccruedValue;
  const totalMonthlySip = investments.reduce(
    (s, inv) => s + Math.max(0, Number(inv.monthlySip) || 0),
    0
  );
  const portfolioGain = directPortfolioValue - totalInvested;
  const portfolioGainPct = totalInvested > 0 ? (portfolioGain / totalInvested) * 100 : 0;

  const pfTotalBalance = savingsAccounts
    .filter((a) => a.bucketType === 'PF Account')
    .reduce((s, a) => s + Math.max(0, Number(a.balance) || 0), 0);

  const assetAllocation = {};
  for (const inv of investments) {
    const cat = inv.category || 'Other';
    assetAllocation[cat] = (assetAllocation[cat] || 0) + resolveInvValue(inv);
  }
  if (pfTotalBalance > 0) {
    assetAllocation['EPF / PF Account'] = pfTotalBalance;
  }
  if (endowmentSummary.endowmentAccruedValue > 0) {
    assetAllocation['Endowment / Insurance'] = endowmentSummary.endowmentAccruedValue;
  }
  const assetAllocationTotal = Math.round(
    Object.values(assetAllocation).reduce((s, v) => s + Math.max(0, Number(v) || 0), 0)
  );

  // Deployable Asset Worth (Loan Closure / Contingency Fund):
  // Includes: Instant Cash + Withdrawable PF + Unreserved Investments + Un-taken Chit Paid Dues
  // Excludes: Locked PF Hold, Gold auto-linked to active Goals, Already-Received Chits, Endowment Maturity (long lock)
  const goldReservedForGoals = goals.some(
    (g) => g.status !== 'completed' && Array.isArray(g.subTasks) && g.subTasks.some((t) => Boolean(t?.linkWealthGold))
  );
  const deployableBreakdown = [];
  const deployableExcluded = [];

  if (savingsAccounts.length > 0) {
    for (const bd of accountBreakdowns) {
      if (bd.liquidAvailable > 0) {
        deployableBreakdown.push({
          id: `dep-acc-${bd.id}`,
          label: bd.accountName,
          category: bd.bucketType === 'PF Account' ? 'PF Withdrawable (75%)' : bd.bucketType,
          group: 'Cash & PF',
          amount: Math.round(bd.liquidAvailable),
        });
      }
      if (bd.lockedAmount > 0) {
        deployableExcluded.push({
          id: `exc-acc-${bd.id}`,
          label: bd.accountName,
          reason: bd.bucketType === 'PF Account' ? 'PF Locked Share' : 'Cooldown / Held Cash',
          amount: Math.round(bd.lockedAmount),
        });
      }
    }
  } else if (totalLiquidSavings > 0) {
    deployableBreakdown.push({
      id: 'dep-liquid-fallback',
      label: 'Liquid Savings',
      category: 'Cash Balance',
      group: 'Cash & PF',
      amount: Math.round(totalLiquidSavings),
    });
  }

  for (const inv of investments) {
    const val = Math.round(resolveInvValue(inv));
    if (val <= 0) continue;
    const isGold =
      inv.metalType === 'gold' || (!inv.metalType && inv.category === 'Gold / SGB');
    if (goldReservedForGoals && isGold) {
      deployableExcluded.push({
        id: `exc-inv-${inv.id}`,
        label: inv.name,
        reason: 'Reserved for Goal (Auto-added Wealth Gold)',
        amount: val,
      });
    } else {
      deployableBreakdown.push({
        id: `dep-inv-${inv.id}`,
        label: inv.name,
        category: inv.category,
        group: 'Investments',
        amount: val,
      });
    }
  }

  for (const chitItem of chitSummary.items) {
    if (!chitItem.alreadyReceived && chitItem.totalPaidDues > 0) {
      deployableBreakdown.push({
        id: `dep-chit-${chitItem.id}`,
        label: chitItem.name,
        category: 'Un-taken Chit Paid Dues',
        group: 'Chits',
        amount: Math.round(chitItem.totalPaidDues),
      });
    } else if (chitItem.alreadyReceived && (chitItem.receivedAmount > 0 || chitItem.totalPaidDues > 0)) {
      deployableExcluded.push({
        id: `exc-chit-${chitItem.id}`,
        label: chitItem.name,
        reason: 'Already Received Chit Money',
        amount: Math.round(chitItem.receivedAmount || chitItem.totalPaidDues),
      });
    }
  }

  for (const ep of endowmentSummary.policies) {
    if (ep.accruedValue > 0) {
      deployableExcluded.push({
        id: `exc-endow-${ep.id}`,
        label: ep.policyName,
        reason: `Future Endowment Payout${ep.payoutDate ? ` (${ep.payoutDate})` : ''}`,
        amount: Math.round(ep.accruedValue),
      });
    }
  }

  const deployableAssetWorth = Math.round(
    deployableBreakdown.reduce((s, item) => s + Math.max(0, Number(item.amount) || 0), 0)
  );

  const goalsSummary = computeGoalsSummary(goals, goldTotalGrams, goldTotalValue);

  // 3. Swiggy & Zepto + Other Expenses + Friend Give/Get Back
  const quickCommerce = computeQuickCommerceSummary(quickCommerceOrders, activeMonth);
  const otherExpenses = computeOtherExpensesSummary(otherExpensesList, activeMonth);
  const friends = computeFriendLedgerSummary(friendTransactions);

  // 4. Cashflow & Salary Ratios (include recurring Savings Contributions in outflow)
  const totalLivingAndFoodSpend = quickCommerce.totalSpend + otherExpenses.totalSpend;
  const totalCommittedOutflow =
    netMonthlyLiabilities +
    totalMonthlySip +
    Math.max(0, monthlySavingsContribution) +
    totalLivingAndFoodSpend;
  const unallocatedMonthlySurplus = monthlyIncome - totalCommittedOutflow;
  const dtiRatio = monthlyIncome > 0 ? (netMonthlyLiabilities / monthlyIncome) * 100 : 0;
  const recurringDtiRatio =
    monthlyIncome > 0 ? (recurringMonthlyLiabilities / monthlyIncome) * 100 : 0;
  const salaryDaysForDebt =
    monthlyIncome > 0 ? Math.min(30, (recurringMonthlyLiabilities / monthlyIncome) * 30) : 0;
  const livingExpensesPctOfIncome =
    monthlyIncome > 0 ? (totalLivingAndFoodSpend / monthlyIncome) * 100 : 0;
  const investmentRate = monthlyIncome > 0 ? (totalMonthlySip / monthlyIncome) * 100 : 0;
  const effectiveMonthlySavings =
    totalMonthlySip + Math.max(0, monthlySavingsContribution) + Math.max(0, unallocatedMonthlySurplus);
  const savingsAndInvestmentRate =
    monthlyIncome > 0
      ? ((totalMonthlySip + Math.max(0, monthlySavingsContribution)) / monthlyIncome) * 100
      : 0;
  const quickCommerceIncomePct =
    monthlyIncome > 0 ? (quickCommerce.totalSpend / monthlyIncome) * 100 : 0;

  // True essential burn uses Monthly Recurring Liabilities + Essential Living (Bike/Fuel, Utilities, Groceries)
  // Runway uses Deployable Asset Worth (Cash + Withdrawable PF + Unreserved Investments + Un-taken Chits)
  const essentialLivingBaseline = Math.max(
    0,
    Math.round(
      otherExpenses.bikeAndFuelTotal +
        (Number(otherExpenses.byCategory?.['Utilities & Bills']) || 0) +
        quickCommerce.groceriesTotal
    )
  );
  const essentialMonthlyBurn = recurringMonthlyLiabilities + essentialLivingBaseline;
  const debtOnlyRunwayMonths =
    recurringMonthlyLiabilities > 0
      ? deployableAssetWorth / recurringMonthlyLiabilities
      : deployableAssetWorth > 0
      ? 12
      : 0;
  const emergencyRunwayMonths =
    essentialMonthlyBurn > 0
      ? deployableAssetWorth / essentialMonthlyBurn
      : deployableAssetWorth > 0
      ? 12
      : 0;

  // Net worth snapshot includes locked PF/hold + Security Deposits + Endowment accrued + Portfolio + Net Friend balances
  const totalAssets =
    totalSavingsBalance + totalPortfolioValue + friends.netToGetBack + totalSecurityDeposits;
  const totalDebtBalance =
    totalLoanPrincipal +
    ccBillsUnpaid +
    friends.netToGiveBack +
    activeProductEmis.reduce(
      (s, e) =>
        s +
        (Number(e.monthlyEmi) || 0) *
          computeRemainingMonths(e.startDate, e.totalMonths, e.remainingMonths, nowRef, e.dueDay),
      0
    );
  const netWorth = totalAssets - totalDebtBalance;

  // 5. Financial Stability Score (0-100 across 5 weighted pillars)
  // Pillar A: Debt & Liability Load (max 25 pts) — scored against Monthly Recurring DTI
  let dtiScore = 0;
  if (monthlyIncome > 0) {
    if (recurringDtiRatio <= 25) dtiScore = 25;
    else if (recurringDtiRatio <= 35) dtiScore = 21;
    else if (recurringDtiRatio <= 45) dtiScore = 15;
    else if (recurringDtiRatio <= 55) dtiScore = 9;
    else dtiScore = 4;
  }

  // Pillar B: Investment & Wealth Building (max 25 pts) — ideal SIP/Savings >= 25% of income
  let investScore = 0;
  if (monthlyIncome > 0) {
    const combinedRate = savingsAndInvestmentRate;
    if (combinedRate >= 30) investScore = 25;
    else if (combinedRate >= 20) investScore = 20;
    else if (combinedRate >= 12) investScore = 14;
    else if (combinedRate >= 5) investScore = 8;
    else investScore = 2;
  }

  // Pillar C: Emergency Runway (max 20 pts) — ideal >= 6 months
  let emergencyScore = 0;
  if (emergencyRunwayMonths >= 6) emergencyScore = 20;
  else if (emergencyRunwayMonths >= 4) emergencyScore = 15;
  else if (emergencyRunwayMonths >= 2) emergencyScore = 10;
  else if (emergencyRunwayMonths >= 1) emergencyScore = 5;
  else emergencyScore = 1;

  // Pillar D: Variable Expenses & Delivery Control (max 15 pts) — ideal <= 12% of salary
  let lifestyleScore = 15;
  if (monthlyIncome > 0) {
    if (livingExpensesPctOfIncome <= 8) lifestyleScore = 15;
    else if (livingExpensesPctOfIncome <= 14) lifestyleScore = 12;
    else if (livingExpensesPctOfIncome <= 22) lifestyleScore = 8;
    else if (livingExpensesPctOfIncome <= 30) lifestyleScore = 4;
    else lifestyleScore = 1;
  }

  // Pillar E: Risk Protection & Interest-Weighted Debt Quality (max 15 pts)
  const activePolicies = normalizedPolicies.filter((p) => p.policyStatus !== 'Expired');
  const expiredPolicies = normalizedPolicies.filter((p) => p.policyStatus === 'Expired');
  const expiringSoonPolicies = normalizedPolicies.filter((p) => p.policyStatus === 'Expiring Soon');

  const hasHealthInsurance = activePolicies.some(
    (p) => p.category === 'Health' || p.category === 'Critical Illness'
  );
  const hasTermLife = activePolicies.some((p) => p.category === 'Term Life');
  const hasAccidentOrLoanShield = activePolicies.some(
    (p) => p.category === 'Personal Accident' || p.category === 'Loan / Credit Protection'
  );

  const totalSumInsured = activePolicies.reduce((s, p) => s + (p.sumInsured || 0), 0);
  const healthSumInsured = activePolicies
    .filter((p) => p.category === 'Health' || p.category === 'Critical Illness')
    .reduce((s, p) => s + (p.sumInsured || 0), 0);
  const debtShieldedAmount = Math.min(
    totalDebtBalance,
    activePolicies
      .filter((p) => p.category === 'Loan / Credit Protection' || p.isAssignedToLender)
      .reduce((s, p) => s + (p.sumInsured || 0), 0)
  );
  const tax80dEligibleTotal = Math.round(
    activePolicies
      .filter((p) => p.category === 'Health' || p.category === 'Critical Illness')
      .reduce((s, p) => s + (p.taxDeductibleAmount !== undefined ? p.taxDeductibleAmount : p.billedAmount), 0)
  );
  const insuranceSummary = {
    activeCount: activePolicies.length,
    expiredCount: expiredPolicies.length,
    expiringSoonCount: expiringSoonPolicies.length,
    totalSumInsured,
    healthSumInsured,
    debtShieldedAmount,
    tax80dEligibleTotal,
    amortizedAnnualTotal: amortizedInsuranceAnnualTotal,
    recurringMonthlyTotal: Math.round(premiumsMonthly),
    expiredNames: expiredPolicies.map((p) => p.policyName),
    expiringSoonNames: expiringSoonPolicies.map((p) => `${p.policyName} (${p.expiryDate})`),
  };

  const wair = debtPayoffComparison.weightedAvgInterestRate;
  let debtQualityPts = 4;
  if (activeDebtItems.length > 0 || ccBillsUnpaid > 0) {
    if (ccBillsUnpaid > 0) debtQualityPts = wair <= 12 ? 1 : 0;
    else if (wair <= 9) debtQualityPts = 4;
    else if (wair <= 12) debtQualityPts = 3;
    else if (wair <= 16) debtQualityPts = 2;
    else if (wair <= 20) debtQualityPts = 1;
    else debtQualityPts = 0;
  }
  let protectionScore = 2;
  if (hasHealthInsurance) protectionScore += 5;
  if (hasTermLife) protectionScore += 3;
  if (hasAccidentOrLoanShield) protectionScore += 1;
  protectionScore = Math.min(15, protectionScore + debtQualityPts);

  const stabilityScore = Math.round(
    dtiScore + investScore + emergencyScore + lifestyleScore + protectionScore
  );

  let stabilityBand = 'Needs Attention';
  if (stabilityScore >= 80) stabilityBand = 'Strong & Resilient';
  else if (stabilityScore >= 65) stabilityBand = 'Healthy (Room to Optimize)';
  else if (stabilityScore >= 45) stabilityBand = 'Moderate / Vulnerable';

  const creditUtilization = computeCreditUtilization(activeCycleCcBills);
  const upcomingDues = computeUpcomingDueDates(ledger, nowRef, 15);
  const upcomingDues30d = computeUpcomingDueDates(ledger, nowRef, 30);
  const upcoming30dDuesTotal = Math.round(
    upcomingDues30d.reduce((s, u) => s + Math.max(0, Number(u.amount) || 0), 0)
  );
  const liquidAfterUpcomingDues = Math.round(deployableAssetWorth - upcoming30dDuesTotal);

  // Goal vs Liquidity Collision Detection
  const goalCollisions = [];
  let monthlyGoalRequiredTotal = 0;
  for (const g of goals) {
    if (g.status === 'completed') continue;
    const tgt = Math.max(0, Number(g.targetAmount) || 0);
    const baseSaved = Math.max(0, Number(g.savedAmount) || 0);
    const hasLinkedGold = Array.isArray(g.subTasks) && g.subTasks.some((t) => Boolean(t?.linkWealthGold));
    const saved =
      hasLinkedGold && goldTotalGrams > 0 && goldTotalValue > 0
        ? Math.min(tgt > 0 ? tgt : Infinity, Math.round(baseSaved + goldTotalValue))
        : baseSaved;
    const gap = Math.max(0, tgt - saved);
    if (gap <= 0) continue;

    let monthsLeft = null;
    if (g.targetDate && /^\d{4}-\d{2}/.test(String(g.targetDate))) {
      const [yStr, mStr] = String(g.targetDate).split('-');
      const y = Number(yStr);
      const m = Number(mStr);
      if (y > 1900 && m >= 1 && m <= 12) {
        monthsLeft = Math.max(1, (y - nowRef.getFullYear()) * 12 + (m - (nowRef.getMonth() + 1)));
      }
    }

    const freeSurplus = Math.max(0, unallocatedMonthlySurplus);
    const requiredMonthly =
      monthsLeft !== null ? Math.ceil(gap / monthsLeft) : Math.round(Math.min(gap, freeSurplus > 0 ? freeSurplus : gap));
    if (monthsLeft !== null) {
      monthlyGoalRequiredTotal += requiredMonthly;
    }

    const shortfallMonthly = monthsLeft !== null ? Math.max(0, requiredMonthly - freeSurplus) : 0;
    let status = 'on_track';
    if (monthsLeft !== null && monthsLeft <= 12 && shortfallMonthly > 0) status = 'crunch';
    else if ((monthsLeft !== null && requiredMonthly > freeSurplus * 0.7) || freeSurplus <= 0) status = 'tight';

    const note =
      monthsLeft !== null
        ? shortfallMonthly > 0
          ? `Needs ${formatINR(requiredMonthly)}/mo over ${monthsLeft} mo (${formatINR(shortfallMonthly)}/mo above free surplus)`
          : `Needs ${formatINR(requiredMonthly)}/mo over ${monthsLeft} mo — fits current surplus`
        : freeSurplus > 0
          ? `Flexible target · ~${Math.ceil(gap / freeSurplus)} mo at current surplus`
          : `Flexible target · No free monthly surplus yet`;

    goalCollisions.push({
      goalId: g.id,
      goalTitle: g.title || 'Goal',
      targetDate: g.targetDate || null,
      gap: Math.round(gap),
      monthsLeft,
      requiredMonthly,
      shortfallMonthly: Math.round(shortfallMonthly),
      status,
      note,
    });
  }

  // Next Rank Boosts Action Queue (highest pointsGain first)
  const nextActions = [];
  if (monthlyIncome > 0 && dtiScore < 25) {
    const nextCap = recurringDtiRatio > 55 ? 55 : recurringDtiRatio > 45 ? 45 : recurringDtiRatio > 35 ? 35 : 25;
    const nextPts = nextCap === 55 ? 9 : nextCap === 45 ? 15 : nextCap === 35 ? 21 : 25;
    const neededDrop = Math.max(0, Math.round(recurringMonthlyLiabilities - (monthlyIncome * nextCap) / 100));
    nextActions.push({
      id: 'boost-dti',
      pillarKey: 'dti',
      pointsGain: nextPts - dtiScore,
      impactRupees: neededDrop,
      title: `Drop DTI below ${nextCap}% (cut ${formatINR(neededDrop)}/mo recurring debt)`,
      detail: `Closing or prepaying a short EMI drops recurring DTI from ${recurringDtiRatio.toFixed(1)}% to <=${nextCap}%.`,
      actionLabel: 'Paydown Debt',
      targetTab: 'liabilities',
    });
  }
  if (debtQualityPts < 4) {
    const topLoan = [...loans]
      .filter((l) => computeLoanPrincipalRemaining(l, nowRef) > 0)
      .sort((a, b) => (Number(b.interestRate) || 0) - (Number(a.interestRate) || 0))[0];
    nextActions.push({
      id: 'boost-debt-quality',
      pillarKey: 'protection',
      pointsGain: Math.max(1, 4 - debtQualityPts),
      impactRupees: debtPayoffComparison.monthlyInterestBurn,
      title: topLoan
        ? `Target "${topLoan.name}" (${topLoan.interestRate}% APR) to cut ${formatINR(debtPayoffComparison.monthlyInterestBurn)}/mo interest`
        : 'Clear unpaid CC balances to unlock Debt Quality points',
      detail: `Your weighted average debt APR is ${wair.toFixed(1)}%. Lowering it under 12% boosts Debt Quality.`,
      actionLabel: 'Prepay Loan',
      targetTab: 'liabilities',
    });
  }
  if (!hasHealthInsurance) {
    nextActions.push({
      id: 'boost-health',
      pillarKey: 'protection',
      pointsGain: 5,
      impactRupees: 0,
      title: 'Add Health Insurance cover (+5 pts instantly)',
      detail: 'Protects emergency cash from sudden hospital bills.',
      actionLabel: 'Add Policy',
      targetTab: 'liabilities',
    });
  }
  if (!hasTermLife && (activeLoans.length > 0 || activeProductEmis.length > 0)) {
    nextActions.push({
      id: 'boost-term',
      pillarKey: 'protection',
      pointsGain: 3,
      impactRupees: 0,
      title: 'Add Term Life cover alongside loans (+3 pts)',
      detail: 'Shields family/dependents from active debt obligations.',
      actionLabel: 'Add Policy',
      targetTab: 'liabilities',
    });
  }
  if (emergencyScore < 20 && essentialMonthlyBurn > 0) {
    const nextMo = emergencyRunwayMonths < 1 ? 1 : emergencyRunwayMonths < 2 ? 2 : emergencyRunwayMonths < 4 ? 4 : 6;
    const nextPts = nextMo === 1 ? 5 : nextMo === 2 ? 10 : nextMo === 4 ? 15 : 20;
    const neededCash = Math.max(0, Math.round(nextMo * essentialMonthlyBurn - totalLiquidSavings));
    nextActions.push({
      id: 'boost-emergency',
      pillarKey: 'emergency',
      pointsGain: nextPts - emergencyScore,
      impactRupees: neededCash,
      title: `Add ${formatINR(neededCash)} to Liquid Cash for ${nextMo}-mo runway`,
      detail: `Raises Emergency Runway from ${emergencyRunwayMonths.toFixed(1)} mo to ${nextMo} mo (true burn ${formatINR(essentialMonthlyBurn)}/mo).`,
      actionLabel: 'Add Savings',
      targetTab: 'investments',
    });
  }
  if (monthlyIncome > 0 && investScore < 25) {
    const nextRate = savingsAndInvestmentRate < 5 ? 5 : savingsAndInvestmentRate < 12 ? 12 : savingsAndInvestmentRate < 20 ? 20 : 30;
    const nextPts = nextRate === 5 ? 8 : nextRate === 12 ? 14 : nextRate === 20 ? 20 : 25;
    const gapSip = Math.max(
      0,
      Math.round((monthlyIncome * nextRate) / 100 - (totalMonthlySip + Math.max(0, monthlySavingsContribution)))
    );
    nextActions.push({
      id: 'boost-invest',
      pillarKey: 'invest',
      pointsGain: nextPts - investScore,
      impactRupees: gapSip,
      title: `Increase SIP / Savings by ${formatINR(gapSip)}/mo to hit ${nextRate}%`,
      detail: `Moves Savings & SIP Rate from ${savingsAndInvestmentRate.toFixed(1)}% to ${nextRate}%.`,
      actionLabel: 'Boost SIP',
      targetTab: 'investments',
    });
  }
  if (monthlyIncome > 0 && lifestyleScore < 15) {
    const nextPct = livingExpensesPctOfIncome > 30 ? 30 : livingExpensesPctOfIncome > 22 ? 22 : livingExpensesPctOfIncome > 14 ? 14 : 8;
    const nextPts = nextPct === 30 ? 4 : nextPct === 22 ? 8 : nextPct === 14 ? 12 : 15;
    const trimAmt = Math.max(0, Math.round(totalLivingAndFoodSpend - (monthlyIncome * nextPct) / 100));
    nextActions.push({
      id: 'boost-lifestyle',
      pillarKey: 'lifestyle',
      pointsGain: nextPts - lifestyleScore,
      impactRupees: trimAmt,
      title: `Trim variable spend by ${formatINR(trimAmt)}/mo (under ${nextPct}%)`,
      detail: `Lowers Delivery + Travel/Bike spend from ${livingExpensesPctOfIncome.toFixed(1)}% to <=${nextPct}% of income.`,
      actionLabel: 'Inspect Spend',
      targetTab: 'expenses',
    });
  }
  nextActions.sort((a, b) => b.pointsGain - a.pointsGain || b.impactRupees - a.impactRupees);
  const monthlyTrends = computeMonthlyTrends(ledger);

  const budgetCfg = profile.categoryBudgets || {};
  const budgets = [
    {
      key: 'quickCommerce',
      label: 'Swiggy & Zepto',
      spent: quickCommerce.totalSpend,
      budget: Number(budgetCfg.quickCommerce) || 0,
    },
    {
      key: 'bikeAndFuel',
      label: 'Bike & Fuel',
      spent: otherExpenses.bikeAndFuelTotal,
      budget: Number(budgetCfg.bikeAndFuel) || 0,
    },
    {
      key: 'travelAndTrips',
      label: 'Travel & Trips',
      spent: otherExpenses.travelAndTripsTotal,
      budget: Number(budgetCfg.travelAndTrips) || 0,
    },
  ].map((b) => {
    const pct = b.budget > 0 ? (b.spent / b.budget) * 100 : 0;
    let status = 'unset';
    if (b.budget > 0) {
      status = pct >= 100 ? 'over' : pct >= 80 ? 'warning' : 'ok';
    }
    return { ...b, pct, status };
  });

  // Compute multi-month historical spend insight across all imported months
  const allQcSummary = computeQuickCommerceSummary(quickCommerceOrders);
  const allExpSummary = computeOtherExpensesSummary(otherExpensesList);
  const distinctHistoryMonths = new Set(
    [...quickCommerceOrders, ...otherExpensesList]
      .map((x) => String(x.date || '').slice(0, 7))
      .filter((m) => /^\d{4}-\d{2}$/.test(m))
  );

  // 6. Personalized Suggestions & Tips Based on User's Report
  const userName = String(profile.userName || '').trim() || 'Loki';
  const suggestions = generateSuggestions({
    userName,
    monthlyIncome,
    dtiRatio,
    netMonthlyLiabilities,
    deduplication,
    creditUtilization,
    budgets,
    loans: activeLoans,
    activeProductEmis,
    creditCardBills: activeCycleCcBills,
    ccBillsUnpaid,
    rentMonthly,
    premiums,
    insuranceSummary,
    totalLoanPrincipal,
    hasHealthInsurance,
    hasTermLife,
    totalLiquidSavings,
    emergencyRunwayMonths,
    targetEmergencyMonths: Number(profile.targetEmergencyMonths) || 6,
    totalMonthlySip,
    monthlySavingsContribution,
    savingsAndInvestmentRate,
    investments,
    assetAllocation,
    directPortfolioValue,
    totalPortfolioValue,
    quickCommerce,
    quickCommerceIncomePct,
    otherExpenses,
    friends,
    livingExpensesPctOfIncome,
    salaryDaysForDebt,
    unallocatedMonthlySurplus,
    activeMonth,
    historyMonthCount: distinctHistoryMonths.size,
    allHistorySpend: allQcSummary.totalSpend + allExpSummary.totalSpend,
    allHistoryShopping: allExpSummary.onlineShoppingTotal,
    allHistoryRides: allExpSummary.ridesTotal,
    debtPayoffComparison,
    goalCollisions,
    essentialMonthlyBurn,
  });

  return {
    activeMonth,
    profile: {
      userName,
      monthlySalary: effectiveSalary,
      otherMonthlyIncome,
      monthlyIncome,
      salaryCreditDay,
      totalLiquidSavings,
      totalLockedSavings,
      totalSavingsBalance,
      monthlySavingsGoal: Number(profile.monthlySavingsGoal) || 0,
      targetEmergencyMonths: Number(profile.targetEmergencyMonths) || 6,
    },
    liabilities: {
      loansMonthly,
      totalLoanPrincipal,
      productEmisMonthly,
      activeProductEmisCount: activeProductEmis.length,
      ccBillsTotal,
      ccBillsYourTotal,
      ccFriendCoveredTotal,
      ccBillsUnpaid,
      rentMonthly,
      premiumsMonthly,
      insuranceMonthlyOnly: Math.round(insuranceMonthlyOnly),
      insurancePeriodicMonthlyEq,
      chitsMonthly,
      unpaidCcNet,
      recurringMonthlyLiabilities,
      recurringDtiRatio,
      amortizedInsuranceAnnualTotal,
      normalizedPolicies,
      insuranceSummary,
      grossMonthlyLiabilities,
      deduplicatedOverlapTotal: deduplication.totalDeduplicated,
      netMonthlyLiabilities,
      debtFreeMonths,
      debtFreeDate,
      activeDebtItems,
      debtPayoffComparison,
      deduplication,
      creditUtilization,
    },
    savingsAndInvestments: {
      totalLiquidSavings,
      totalLockedSavings,
      pfLockedTotal,
      holdLockedTotal,
      earliestUnlockDate,
      totalSavingsBalance,
      accountBreakdowns,
      monthlySavingsContribution,
      totalInvested,
      totalPortfolioValue,
      pfTotalBalance: Math.round(pfTotalBalance),
      assetAllocationTotal,
      deployableAssetWorth,
      deployableBreakdown,
      deployableExcluded,
      totalSecurityDeposits,
      endowmentAccruedValue: endowmentSummary.endowmentAccruedValue,
      endowmentProjectedPayout: endowmentSummary.endowmentProjectedPayout,
      endowmentPolicies: endowmentSummary.policies,
      chitSummary,
      goldTotalGrams,
      goldTotalPoun,
      silverTotalGrams,
      platinumTotalGrams,
      portfolioGain,
      portfolioGainPct,
      totalMonthlySip,
      assetAllocation,
    },
    goals: {
      ...goalsSummary,
      monthlyGoalRequiredTotal,
      collisions: goalCollisions,
    },
    quickCommerce,
    otherExpenses,
    friends,
    budgets,
    upcomingDues,
    monthlyTrends,
    cashflow: {
      monthlySalary: effectiveSalary,
      otherMonthlyIncome,
      monthlyIncome,
      netMonthlyLiabilities,
      totalMonthlySip,
      quickCommerceSpend: quickCommerce.totalSpend,
      otherExpensesSpend: otherExpenses.totalSpend,
      totalLivingAndFoodSpend,
      essentialLivingBaseline,
      essentialMonthlyBurn,
      upcoming30dDuesTotal,
      liquidAfterUpcomingDues,
      totalCommittedOutflow,
      unallocatedMonthlySurplus,
      effectiveMonthlySavings,
      dtiRatio,
      salaryDaysForDebt,
      livingExpensesPctOfIncome,
      investmentRate,
      savingsAndInvestmentRate,
      quickCommerceIncomePct,
      debtOnlyRunwayMonths,
      emergencyRunwayMonths,
      totalAssets,
      totalDebtBalance,
      netWorth,
    },
    stability: {
      score: stabilityScore,
      band: stabilityBand,
      weightedAvgInterestRate: wair,
      monthlyInterestBurn: debtPayoffComparison.monthlyInterestBurn,
      nextActions,
      pillars: [
        {
          key: 'dti',
          label: 'Liability Load (DTI)',
          score: dtiScore,
          max: 25,
          metric: `${recurringDtiRatio.toFixed(1)}% of salary`,
          hint: '25 pts at ≤25% DTI · ≤35%: 21 · ≤45%: 15 · ≤55%: 9 · >55%: 4 pts',
        },
        {
          key: 'invest',
          label: 'Savings & SIP Rate',
          score: investScore,
          max: 25,
          metric: `${savingsAndInvestmentRate.toFixed(1)}% of salary`,
          hint: '25 pts at ≥30% SIP+Savings · ≥20%: 20 · ≥12%: 14 · ≥5%: 8 pts',
        },
        {
          key: 'emergency',
          label: 'Emergency Runway',
          score: emergencyScore,
          max: 20,
          metric: `${emergencyRunwayMonths.toFixed(1)} mo (burn ${formatINR(essentialMonthlyBurn)}/mo)`,
          hint: '20 pts at ≥6 mo liquid runway · ≥4 mo: 15 · ≥2 mo: 10 · ≥1 mo: 5 pts',
        },
        {
          key: 'lifestyle',
          label: 'Expenses & Delivery',
          score: lifestyleScore,
          max: 15,
          metric: `${livingExpensesPctOfIncome.toFixed(1)}% of salary`,
          hint: '15 pts at ≤8% variable spend · ≤14%: 12 · ≤22%: 8 · ≤30%: 4 pts',
        },
        {
          key: 'protection',
          label: 'Insurance & Debt Quality',
          score: protectionScore,
          max: 15,
          metric: `${hasHealthInsurance ? 'Health ✓' : 'No Health'} · ${hasTermLife ? 'Term ✓' : 'No Term'} · ${wair.toFixed(1)}% APR`,
          hint: '15 pts = Health (5) + Term (3) + Rider (1) + Base (2) + Low-APR Debt (up to 4)',
        },
      ],
    },
    suggestions,
  };
}

function generateSuggestions(ctx) {
  const tips = [];

  // 1. Deduplication feedback / potential overlap alerts
  if (ctx.deduplication.totalDeduplicated > 0) {
    tips.push({
      id: 'dedup-active',
      priority: 'info',
      category: 'Smart Deduplication',
      title: `Prevented ${formatINR(ctx.deduplication.totalDeduplicated)}/mo double-counting`,
      detail: `Your Product EMIs billed onto credit cards are automatically subtracted from your gross liabilities (${formatINR(ctx.netMonthlyLiabilities + ctx.deduplication.totalDeduplicated)} gross → ${formatINR(ctx.netMonthlyLiabilities)} true monthly outflow). Keep paying the full Credit Card statement on time to avoid 36–42% APR charges.`,
      impactMonthly: 0,
      actionLabel: 'Review CC & EMI Links',
      targetTab: 'liabilities',
    });
  }

  for (const overlap of ctx.deduplication.potentialOverlaps) {
    tips.push({
      id: `overlap-${overlap.emiId}`,
      priority: 'high',
      category: 'Smart Deduplication',
      title: `Possible double-count on "${overlap.productName}"`,
      detail: `${overlap.reason} Linking it to "${overlap.cardName}" will remove ${formatINR(overlap.monthlyEmi)}/mo from your net liability total.`,
      impactMonthly: overlap.monthlyEmi,
      actionLabel: 'Fix in Liabilities',
      targetTab: 'liabilities',
    });
  }

  // 2. High-interest debt vs low-yield assets
  const expensiveLoans = ctx.loans
    .filter((l) => (Number(l.interestRate) || 0) >= 11.5 && computeLoanPrincipalRemaining(l) > 0)
    .sort((a, b) => (Number(b.interestRate) || 0) - (Number(a.interestRate) || 0));

  if (expensiveLoans.length > 0) {
    const top = expensiveLoans[0];
    const topPrincipal = computeLoanPrincipalRemaining(top);
    const extraPrepay = Math.min(Math.round(ctx.monthlyIncome * 0.05) || 5000, topPrincipal);
    tips.push({
      id: `high-interest-${top.id}`,
      priority: 'high',
      category: 'Debt Optimization',
      title: `Prioritize prepaying "${top.name}" (${top.interestRate}% p.a.)`,
      detail: `At ${top.interestRate}% interest on ${formatINR(topPrincipal)} principal, this loan costs significantly more than typical FD/debt returns (~7%). Adding ${formatINR(extraPrepay)}/mo extra prepayment directly reduces principal and shortens tenure.`,
      impactMonthly: Math.round((extraPrepay * (Number(top.interestRate) / 100)) / 12),
      actionLabel: 'Inspect Loans',
      targetTab: 'liabilities',
    });
  }

  // 3. Debt-to-income check
  if (ctx.monthlyIncome > 0 && ctx.dtiRatio > 40) {
    const targetCap = ctx.monthlyIncome * 0.35;
    const excess = ctx.netMonthlyLiabilities - targetCap;
    tips.push({
      id: 'dti-high',
      priority: 'high',
      category: 'Cashflow Stability',
      title: `Liability ratio is ${ctx.dtiRatio.toFixed(1)}% (target ≤ 35%)`,
      detail: `Your true monthly liabilities (${formatINR(ctx.netMonthlyLiabilities)}) exceed the 35% comfort ceiling (${formatINR(targetCap)}) by ${formatINR(excess)}/mo. Pause new Product EMIs until at least one active EMI finishes.`,
      impactMonthly: Math.round(excess),
      actionLabel: 'Simulate Paydown',
      targetTab: 'advisor',
    });
  }

  // 4. Emergency fund runway
  const targetMonths = ctx.targetEmergencyMonths || 6;
  const burnBaseline = ctx.essentialMonthlyBurn || ctx.netMonthlyLiabilities;
  const targetFund = Math.round(burnBaseline * targetMonths);
  if (burnBaseline > 0 && ctx.emergencyRunwayMonths < targetMonths) {
    const shortfall = Math.max(0, targetFund - ctx.totalLiquidSavings);
    const monthlyTopUp = Math.round(shortfall / 12);
    tips.push({
      id: 'emergency-runway',
      priority: ctx.emergencyRunwayMonths < 3 ? 'high' : 'medium',
      category: 'Emergency Buffer',
      title: `Emergency fund covers ${ctx.emergencyRunwayMonths.toFixed(1)} months (target ${targetMonths} mo)`,
      detail: `You have ${formatINR(ctx.totalLiquidSavings)} in instant liquid savings against ${formatINR(burnBaseline)}/mo true essential burn. Building an extra ${formatINR(shortfall)} (about ${formatINR(monthlyTopUp)}/mo over 12 months) secures your ${targetMonths}-month buffer.`,
      impactMonthly: monthlyTopUp,
      actionLabel: 'Update Savings',
      targetTab: 'investments',
    });
  }

  // 5. Swiggy & Zepto expense analysis
  if (ctx.quickCommerce.totalSpend > 0) {
    const qcPct = ctx.quickCommerceIncomePct;
    const discretionary = ctx.quickCommerce.discretionaryDeliverySpend;
    const cutTarget = Math.round(discretionary * 0.35);
    // 10-year future value at 12% p.a. SIP
    const r = 0.12 / 12;
    const fv10Yr = cutTarget > 0 ? Math.round(cutTarget * ((Math.pow(1 + r, 120) - 1) / r) * (1 + r)) : 0;

    if (qcPct > 5 || ctx.quickCommerce.impulseCount >= 4) {
      tips.push({
        id: 'quick-commerce-trim',
        priority: qcPct > 8 ? 'high' : 'medium',
        category: 'Food & Quick-Commerce Habits',
        title: `${ctx.userName}, trim Swiggy & Zepto spend (${formatINR(ctx.quickCommerce.totalSpend)} in ${formatMonthLabel(ctx.activeMonth)})`,
        detail: `You placed ${ctx.quickCommerce.orderCount} orders averaging ${formatINR(ctx.quickCommerce.averageOrderValue)} (${qcPct.toFixed(1)}% of income; ${ctx.quickCommerce.impulseCount} snacks/late-night orders totaling ${formatINR(ctx.quickCommerce.impulseTotal)}). Cutting non-grocery delivery orders by 35% saves ${formatINR(cutTarget)}/mo — invested in a 12% SIP, that compounds to ~${formatINR(fv10Yr)} in 10 years.`,
        impactMonthly: cutTarget,
        actionLabel: 'Analyze Orders',
        targetTab: 'expenses',
      });
    } else {
      tips.push({
        id: 'quick-commerce-healthy',
        priority: 'info',
        category: 'Food & Quick-Commerce Habits',
        title: `Nice discipline, ${ctx.userName} — Swiggy & Zepto is contained (${qcPct.toFixed(1)}% of income)`,
        detail: `${ctx.quickCommerce.orderCount} orders totaling ${formatINR(ctx.quickCommerce.totalSpend)} in ${formatMonthLabel(ctx.activeMonth)}. Batching Zepto grocery carts once a week can still save ~${formatINR(ctx.quickCommerce.feesTotal)}/mo in delivery & handling fees.`,
        impactMonthly: Math.round(ctx.quickCommerce.feesTotal),
        actionLabel: 'View Breakdown',
        targetTab: 'expenses',
      });
    }
  }

  // 6. Investments & Asset Allocation
  if (ctx.monthlyIncome > 0 && ctx.savingsAndInvestmentRate < 20) {
    const targetSip = Math.round(ctx.monthlyIncome * 0.2);
    const gap = Math.max(0, targetSip - ctx.totalMonthlySip);
    tips.push({
      id: 'sip-stepup',
      priority: 'medium',
      category: 'Wealth & Investments',
      title: `Step up monthly investments from ${ctx.savingsAndInvestmentRate.toFixed(1)}% to 20%+`,
      detail: `Your current SIPs total ${formatINR(ctx.totalMonthlySip)}/mo. Redirecting ${formatINR(Math.min(gap, Math.max(2000, ctx.unallocatedMonthlySurplus)))}/mo from unallocated cashflow or dining spend accelerates long-term wealth.`,
      impactMonthly: gap,
      actionLabel: 'Manage Investments',
      targetTab: 'investments',
    });
  }

  if (ctx.directPortfolioValue > 0) {
    const equityVal =
      (ctx.assetAllocation['Mutual Funds / SIP'] || 0) +
      (ctx.assetAllocation['Stocks / Equity'] || 0);
    const equityShare = (equityVal / ctx.directPortfolioValue) * 100;
    if (equityShare < 35) {
      tips.push({
        id: 'allocation-equity-low',
        priority: 'medium',
        category: 'Asset Allocation',
        title: `Equity allocation is low (${equityShare.toFixed(0)}% of investments)`,
        detail: `Most of your ${formatINR(ctx.directPortfolioValue)} direct investment portfolio sits in fixed-income or metals. For goals >5 years away, gradually tilting new SIPs toward diversified index/flexi-cap mutual funds helps beat inflation.`,
        impactMonthly: 0,
        actionLabel: 'Check Allocation',
        targetTab: 'investments',
      });
    }
  }

  // 7. Insurance, Expiry Status, Debt Protection & Credit Card checks
  if (ctx.insuranceSummary?.expiredCount > 0) {
    tips.push({
      id: 'expired-insurance-policy',
      priority: 'high',
      category: 'Risk Protection',
      title: `${ctx.insuranceSummary.expiredCount} insurance ${
        ctx.insuranceSummary.expiredCount > 1 ? 'policies have' : 'policy has'
      } expired (${ctx.insuranceSummary.expiredNames.slice(0, 2).join(', ')})`,
      detail: 'Expired policies give zero active cover and drop your Stability Score. Renew or add your replacement insurer policy so coverage stays uninterrupted.',
      impactMonthly: 0,
      actionLabel: 'Review Policies',
      targetTab: 'liabilities',
    });
  }

  if (ctx.insuranceSummary?.expiringSoonCount > 0) {
    tips.push({
      id: 'expiring-soon-insurance',
      priority: 'medium',
      category: 'Risk Protection',
      title: `Policy expiring within 30 days: ${ctx.insuranceSummary.expiringSoonNames[0]}`,
      detail: 'Review renewal quotes before expiry to preserve waiting-period credits and continuous no-claim bonus.',
      impactMonthly: 0,
      actionLabel: 'Check Policies',
      targetTab: 'liabilities',
    });
  }

  if (!ctx.hasHealthInsurance) {
    tips.push({
      id: 'missing-health-insurance',
      priority: 'high',
      category: 'Risk Protection',
      title: 'No active Health Insurance policy detected',
      detail: 'A single hospitalization can wipe out your emergency savings and force high-interest debt. Add a dedicated health cover (₹10L+ base or super top-up) even if paid annually or multi-year.',
      impactMonthly: 0,
      actionLabel: 'Add Policy',
      targetTab: 'liabilities',
    });
  } else if (ctx.insuranceSummary?.healthSumInsured > 0 && ctx.insuranceSummary.healthSumInsured < 500000) {
    tips.push({
      id: 'health-cover-low',
      priority: 'medium',
      category: 'Risk Protection',
      title: `Health cover is ${formatINR(ctx.insuranceSummary.healthSumInsured)} (consider ₹10L+ total)`,
      detail: 'Metro medical inflation can exceed ₹5L on a single surgery. Adding a low-cost super top-up raises your Sum Insured without high premiums.',
      impactMonthly: 0,
      actionLabel: 'Update Policy',
      targetTab: 'liabilities',
    });
  }

  if (!ctx.hasTermLife && (ctx.loans.length > 0 || ctx.activeProductEmis.length > 0)) {
    const shielded = ctx.insuranceSummary?.debtShieldedAmount || 0;
    const unshielded = Math.max(0, (ctx.totalLoanPrincipal || 0) - shielded);
    if (unshielded > 50000 || shielded === 0) {
      tips.push({
        id: 'missing-term-life',
        priority: 'medium',
        category: 'Risk Protection',
        title:
          shielded > 0
            ? `${formatINR(unshielded)} loan balance lacks Term / Loan Protection`
            : 'Consider Term Life cover alongside active loans',
        detail:
          shielded > 0
            ? `Your Loan Protection covers ${formatINR(shielded)}, leaving ${formatINR(unshielded)} exposed. A pure Term Life policy (10–15x annual income) shields your family completely.`
            : 'With active debt obligations, a pure Term Life policy (10–15x annual income) ensures liabilities never burden dependents.',
        impactMonthly: 0,
        actionLabel: 'Add Policy',
        targetTab: 'liabilities',
      });
    }
  }

  if (ctx.insuranceSummary?.tax80dEligibleTotal > 0) {
    tips.push({
      id: 'tax-80d-insurance',
      priority: 'info',
      category: 'Tax Optimization (80D)',
      title: `${formatINR(ctx.insuranceSummary.tax80dEligibleTotal)} eligible under Section 80D`,
      detail: `Active health/critical policies qualify up to ₹25,000 deduction (old tax regime). Amortized cover cost across all policies is ${formatINR(ctx.insuranceSummary.amortizedAnnualTotal)}/yr.`,
      impactMonthly: 0,
      actionLabel: 'View Policies',
      targetTab: 'liabilities',
    });
  }

  if (ctx.ccBillsUnpaid > 0) {
    tips.push({
      id: 'unpaid-cc-reminder',
      priority: 'medium',
      category: 'Credit Card Discipline',
      title: `Pay ${formatINR(ctx.ccBillsUnpaid)} in unpaid CC statements in full`,
      detail: 'Paying only the minimum due triggers 36–42% annualized interest and forfeits the interest-free grace period on new purchases.',
      impactMonthly: 0,
      actionLabel: 'Mark Paid / View Bills',
      targetTab: 'liabilities',
    });
  }

  // 8. Bike Maintenance, Fuel, Travel & Trips analysis
  if (ctx.otherExpenses && ctx.otherExpenses.totalSpend > 0) {
    const vehicleAndTravel =
      ctx.otherExpenses.bikeAndFuelTotal + ctx.otherExpenses.travelAndTripsTotal;
    const pct = ctx.monthlyIncome > 0 ? (vehicleAndTravel / ctx.monthlyIncome) * 100 : 0;
    if (pct >= 7) {
      const monthlySinking = Math.round(vehicleAndTravel * 0.6);
      tips.push({
        id: 'bike-travel-budget',
        priority: pct >= 12 ? 'high' : 'medium',
        category: 'Bike, Fuel & Travel',
        title: `${ctx.userName}, Bike/Fuel & Trips took ${formatINR(vehicleAndTravel)} (${pct.toFixed(1)}% of salary)`,
        detail: `Bike & Fuel (${formatINR(ctx.otherExpenses.bikeAndFuelTotal)}) plus Travel & Trips (${formatINR(ctx.otherExpenses.travelAndTripsTotal)}) added up this month. Keep a dedicated ${formatINR(monthlySinking)}/mo Ride & Travel pocket so servicing or weekend trips never spill onto your credit card.`,
        impactMonthly: Math.round(vehicleAndTravel * 0.15),
        actionLabel: 'Inspect Expenses',
        targetTab: 'expenses',
      });
    }
  }

  // 9. Friend Give & Get Back reminders
  if (ctx.friends && ctx.friends.totalToGetBack >= 2000) {
    const topFriend = ctx.friends.byFriend.find((f) => f.netBalance > 0);
    const topHint = topFriend
      ? ` (largest: ${topFriend.friendName} owes ${formatINR(topFriend.netBalance)})`
      : '';
    tips.push({
      id: 'friends-receivable',
      priority: ctx.friends.totalToGetBack >= 10000 ? 'high' : 'medium',
      category: 'Friend Ledger',
      title: `Collect ${formatINR(ctx.friends.totalToGetBack)} pending from friends${topHint}`,
      detail: `You have ${ctx.friends.pendingCount} pending friend entries (net balance ${ctx.friends.netFriendBalance >= 0 ? '+' : ''}${formatINR(ctx.friends.netFriendBalance)}). Settling receivables directly boosts your liquid emergency cash.`,
      impactMonthly: 0,
      actionLabel: 'Open Friend Ledger',
      targetTab: 'friends',
    });
  }

  if (ctx.friends && ctx.friends.totalToGiveBack > 0) {
    tips.push({
      id: 'friends-payable',
      priority: 'info',
      category: 'Friend Ledger',
      title: `Remember ${formatINR(ctx.friends.totalToGiveBack)} to give back to friends`,
      detail: `Set aside ${formatINR(ctx.friends.totalToGiveBack)} from this month's surplus so friend dues stay zero before next salary credit.`,
      impactMonthly: 0,
      actionLabel: 'Settle Dues',
      targetTab: 'friends',
    });
  }

  // 10. Salary Work-Days Insight & Unallocated surplus tip
  if (ctx.monthlyIncome > 0 && ctx.salaryDaysForDebt >= 11) {
    tips.push({
      id: 'salary-debt-days',
      priority: 'info',
      category: 'Salary Analysis',
      title: `${ctx.salaryDaysForDebt.toFixed(1)} days of your monthly salary go to liabilities`,
      detail: `Out of 30 days, your net liabilities (${formatINR(ctx.netMonthlyLiabilities)}/mo) consume ${ctx.salaryDaysForDebt.toFixed(1)} days of salary. As your Gadget EMIs finish, redirect their freed EMI into SIPs to shrink debt days below 9.`,
      impactMonthly: 0,
      actionLabel: 'View Salary Split',
      targetTab: 'overview',
    });
  }

  if (ctx.creditUtilization?.highUtilizationCards?.length > 0) {
    const topCard = ctx.creditUtilization.highUtilizationCards[0];
    tips.push({
      id: `cc-util-${topCard.id}`,
      priority: topCard.utilizationPct >= 50 ? 'high' : 'medium',
      category: 'CIBIL & Credit Utilization',
      title: `${topCard.cardName} utilization is ${topCard.utilizationPct.toFixed(0)}% (keep ≤ 30%)`,
      detail: `Your statement (${formatINR(topCard.statementAmount)}) uses ${topCard.utilizationPct.toFixed(1)}% of its ${formatINR(topCard.creditLimit)} limit. Paying part of the balance before statement generation keeps CIBIL utilization healthy.`,
      impactMonthly: 0,
      actionLabel: 'Check Card Bills',
      targetTab: 'liabilities',
    });
  }

  for (const b of ctx.budgets || []) {
    if (b.status === 'over' || b.status === 'warning') {
      tips.push({
        id: `budget-${b.key}`,
        priority: b.status === 'over' ? 'high' : 'medium',
        category: 'Monthly Budget Guard',
        title: `${b.label} ${b.status === 'over' ? 'exceeded' : 'is at'} ${b.pct.toFixed(0)}% of your ${formatINR(b.budget)} cap`,
        detail: `Spent ${formatINR(b.spent)} out of your ${formatINR(b.budget)} target this month.`,
        impactMonthly: Math.max(0, Math.round(b.spent - b.budget)),
        actionLabel: 'Review Spend',
        targetTab: 'expenses',
      });
    }
  }

  if (ctx.historyMonthCount >= 2 && ctx.allHistorySpend > 0) {
    const avgMonthlyVariable = Math.round(ctx.allHistorySpend / ctx.historyMonthCount);
    const shoppingNote =
      ctx.allHistoryShopping > 0
        ? ` Online shopping (Amazon/Flipkart/Myntra) totals ${formatINR(ctx.allHistoryShopping)}`
        : '';
    const ridesNote =
      ctx.allHistoryRides > 0 ? ` and Rapido/Ola rides total ${formatINR(ctx.allHistoryRides)}` : '';
    tips.push({
      id: 'multi-month-history-insight',
      priority: 'info',
      category: 'Historical Spend Trend',
      title: `${ctx.userName}, your ${ctx.historyMonthCount}-month average variable spend is ${formatINR(avgMonthlyVariable)}/mo`,
      detail: `Across ${ctx.historyMonthCount} tracked months, total food, shopping, bike & travel spend is ${formatINR(ctx.allHistorySpend)}.${shoppingNote}${ridesNote}. Keeping variable spend under 20% of salary locks in steady wealth growth.`,
      impactMonthly: Math.round(avgMonthlyVariable * 0.15),
      actionLabel: 'Explore History',
      targetTab: 'expenses',
    });
  }

  // 11. Debt Avalanche Rollover & Goal Liquidity Collisions
  if (ctx.debtPayoffComparison?.avalanche?.interestSaved >= 1500) {
    const av = ctx.debtPayoffComparison.avalanche;
    tips.push({
      id: 'avalanche-rollover-insight',
      priority: av.interestSaved >= 10000 ? 'high' : 'medium',
      category: 'Avalanche Strategy',
      title: `Roll freed EMIs via Avalanche to save ${formatINR(av.interestSaved)} interest (${av.monthsSaved} mo faster)`,
      detail: `Instead of spending freed EMIs when short loans end, rolling them automatically into your highest-interest loan closes everything in ${av.months} mo (${formatMonthLabel(av.debtFreeDate)}) without adding any extra salary burden.`,
      impactMonthly: ctx.debtPayoffComparison.monthlyInterestBurn,
      actionLabel: 'Compare Strategies',
      targetTab: 'advisor',
    });
  }

  const crunchGoals = (ctx.goalCollisions || []).filter((g) => g.status === 'crunch');
  if (crunchGoals.length > 0) {
    const topG = crunchGoals[0];
    tips.push({
      id: `goal-collision-${topG.goalId}`,
      priority: 'high',
      category: 'Goal Funding Collision',
      title: `Goal "${topG.goalTitle}" is ${formatINR(topG.shortfallMonthly)}/mo short of target date`,
      detail: `${topG.note}. Either extend the target month, trim delivery spend, or adjust monthly SIP allocation so emergency reserves aren't drained.`,
      impactMonthly: topG.shortfallMonthly,
      actionLabel: 'Review Goals',
      targetTab: 'investments',
    });
  }

  if (ctx.unallocatedMonthlySurplus > 5000) {
    tips.push({
      id: 'deploy-surplus',
      priority: 'info',
      category: 'Cashflow Optimization',
      title: `Deploy ${formatINR(ctx.unallocatedMonthlySurplus)}/mo unallocated surplus`,
      detail: `After net liabilities, SIPs, and Swiggy/Zepto orders, you still have ${formatINR(ctx.unallocatedMonthlySurplus)}/mo idle. Sweep it into your emergency buffer (if <6 months) or auto-step-up your SIP.`,
      impactMonthly: Math.round(ctx.unallocatedMonthlySurplus),
      actionLabel: 'Plan Allocation',
      targetTab: 'advisor',
    });
  }

  const priorityRank = { high: 0, medium: 1, info: 2 };
  tips.sort((a, b) => (priorityRank[a.priority] ?? 9) - (priorityRank[b.priority] ?? 9));
  return tips;
}

/**
 * Parse pasted Swiggy / Zepto order text or CSV lines into structured order drafts.
 * Supports lines like:
 *   "Swiggy, Biryani Blues, 450, 2026-12-05, Meals"
 *   "Zepto - Milk & Eggs - ₹320 - 2026-12-07"
 *   "Swiggy Instamart | Groceries | 680"
 *
 * @param {string} rawText
 * @returns {Array}
 */
export function parseQuickCommerceText(rawText) {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const today = new Date().toISOString().slice(0, 10);
  const parsed = [];

  for (const line of lines) {
    // Skip obvious header row
    if (/^platform\b/i.test(line) && /amount/i.test(line)) continue;

    const lower = line.toLowerCase();
    let platform = 'Swiggy Food';
    if (lower.includes('zomato')) platform = 'Zomato';
    else if (lower.includes('zepto')) platform = 'Zepto';
    else if (lower.includes('instamart')) platform = 'Swiggy Instamart';
    else if (lower.includes('swiggy')) platform = 'Swiggy Food';

    // Extract date YYYY-MM-DD if present
    const dateMatch = line.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
    const date = dateMatch ? dateMatch[1] : today;

    // Extract amount (prefer ₹123 or standalone number not part of date)
    const strippedDate = dateMatch ? line.replace(dateMatch[0], ' ') : line;
    const currencyMatch = strippedDate.match(/(?:₹|rs\.?|inr)\s*([0-9]+(?:,[0-9]{2,3})*(?:\.[0-9]+)?)/i);
    let amount = 0;
    if (currencyMatch) {
      amount = Number(currencyMatch[1].replace(/,/g, ''));
    } else {
      const nums = strippedDate.match(/\b([0-9]{2,6}(?:\.[0-9]{1,2})?)\b/g);
      if (nums && nums.length > 0) {
        amount = Number(nums[nums.length - 1]);
      }
    }
    if (!amount || Number.isNaN(amount)) continue;

    // Determine category
    let category = platform === 'Swiggy Food' ? 'Meals / Restaurant' : 'Groceries & Essentials';
    let isLateNight = false;
    if (/late\s*night|midnight|11\s*pm|12\s*am|1\s*am|2\s*am/i.test(line)) {
      category = 'Late-Night Impulse';
      isLateNight = true;
    } else if (/snack|chips|chocolate|ice\s*cream|dessert|pizza|burger|craving/i.test(line)) {
      category = 'Snacks & Cravings';
    } else if (/coffee|tea|chai|cold\s*brew|shake|boba|beverage/i.test(line)) {
      category = 'Coffee / Beverages';
    } else if (/grocery|groceries|milk|veg|fruit|atta|rice|eggs|bread|essentials/i.test(line)) {
      category = 'Groceries & Essentials';
    }

    // Build clean title from delimiters or text
    const parts = line
      .split(/[,\-|]+/)
      .map((p) => p.trim())
      .filter(
        (p) =>
          p &&
          !/^(swiggy|swiggy food|swiggy instamart|zepto)$/i.test(p) &&
          !/^20\d{2}-\d{2}-\d{2}$/.test(p) &&
          !/^(?:₹|rs\.?|inr)?\s*[0-9,]+(?:\.[0-9]+)?$/i.test(p)
      );

    const title = parts.length > 0 ? parts.slice(0, 2).join(' — ') : `${platform} Order`;

    parsed.push({
      platform,
      title,
      category,
      amount,
      feesAndTip: Math.round(amount * 0.06),
      date,
      isLateNight,
    });
  }

  return parsed;
}

/**
 * Universal statement/SMS/notes parser supporting Swiggy/Zepto, Bike/Fuel/Travel, and Friends splits.
 * @param {string} rawText
 */
export function parseUniversalStatementText(rawText) {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const today = new Date().toISOString().slice(0, 10);
  const results = [];

  for (const line of lines) {
    const lower = line.toLowerCase();
    if (
      lower.includes('swiggy') ||
      lower.includes('zomato') ||
      lower.includes('zepto') ||
      lower.includes('instamart')
    ) {
      const qc = parseQuickCommerceText(line);
      for (const item of qc) {
        results.push({
          target: 'quickCommerceOrders',
          summary: `${item.platform}: ${item.title} (${formatINR(item.amount)})`,
          payload: item,
        });
      }
      continue;
    }

    const dateMatch = line.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
    const date = dateMatch ? dateMatch[1] : today;
    const strippedDate = dateMatch ? line.replace(dateMatch[0], ' ') : line;
    const currencyMatch = strippedDate.match(/(?:₹|rs\.?|inr)\s*([0-9]+(?:,[0-9]{2,3})*(?:\.[0-9]+)?)/i);
    let amount = 0;
    if (currencyMatch) {
      amount = Number(currencyMatch[1].replace(/,/g, ''));
    } else {
      const nums = strippedDate.match(/\b([0-9]{2,6}(?:\.[0-9]{1,2})?)\b/g);
      if (nums && nums.length > 0) amount = Number(nums[nums.length - 1]);
    }
    if (!amount || Number.isNaN(amount)) continue;

    // Friend transaction heuristic
    if (/\b(lent|owe|owed|split|friend|paid for|get back|give back)\b/i.test(line)) {
      const direction = /\b(owe|owed|borrowed|give back)\b/i.test(line) ? 'owe' : 'give';
      const nameMatch = line.match(/(?:to|from|with|for)\s+([A-Z][a-zA-Z]{1,20})/);
      const friendName = nameMatch ? nameMatch[1] : 'Friend';
      results.push({
        target: 'friendTransactions',
        summary: `Friend (${direction === 'give' ? 'Get Back' : 'Give Back'}): ${friendName} ${formatINR(amount)}`,
        payload: {
          friendName,
          direction,
          amount,
          reason: line.slice(0, 70),
          date,
          status: 'pending',
        },
      });
      continue;
    }

    // Other Expense heuristic (Fuel, Bike Maintenance, Rides, Shopping, Travel, Trips)
    let category = 'Shopping & Other';
    if (/\b(petrol|diesel|shell|hp|indian\s*oil|iocl|bpcl|fuel)\b/i.test(line)) {
      category = 'Fuel';
    } else if (/\b(bike|service|oil|chain|tyre|brake|helmet|mechanic)\b/i.test(line)) {
      category = 'Bike Maintenance';
    } else if (/\b(rapido|ola|uber|cab|auto|ride)\b/i.test(line)) {
      category = 'Rides (Rapido / Ola)';
    } else if (/\b(amazon|flipkart|myntra|ajio|nykaa|meesho)\b/i.test(line)) {
      category = 'Online Shopping';
    } else if (/\b(trip|hotel|homestay|flight|resort|holiday|goa|coorg|chikmagalur)\b/i.test(line)) {
      category = 'Trips & Holidays';
    } else if (/\b(metro|bus|train|irctc|toll|commute)\b/i.test(line)) {
      category = 'Travel & Commute';
    }

    results.push({
      target: 'otherExpenses',
      summary: `${category}: ${line.slice(0, 32)} (${formatINR(amount)})`,
      payload: {
        title: line.replace(/(?:₹|rs\.?|inr)\s*[0-9,.]+/gi, '').replace(/\b20\d{2}-\d{2}-\d{2}\b/, '').trim() || category,
        category,
        amount,
        date,
        notes: 'Imported via Smart Paste',
      },
    });
  }

  return results;
}

/**
 * Item-level two-way merge across collections so offline edits on PC and APK never overwrite each other.
 * Uses per-item updatedAt (falling back to parent ledger updatedAt) and honors deletedAt tombstones.
 * @param {object} localLedger
 * @param {object} remoteLedger
 */
export function mergeLedgers(localLedger, remoteLedger) {
  if (localLedger?.meta?.isSampleData && remoteLedger && !remoteLedger?.meta?.isSampleData) {
    return {
      ...remoteLedger,
      meta: {
        ...(remoteLedger.meta || {}),
        isSampleData: false,
      },
    };
  }
  const localTs = localLedger?.meta?.updatedAt || new Date(0).toISOString();
  const remoteTs = remoteLedger?.meta?.updatedAt || new Date(0).toISOString();
  const preferRemoteProfile = Date.parse(remoteTs) >= Date.parse(localTs);

  const collections = [
    'loans',
    'productEmis',
    'creditCardBills',
    'savedCreditCards',
    'rents',
    'premiums',
    'savingsAccounts',
    'investments',
    'chitFunds',
    'goals',
    'quickCommerceOrders',
    'otherExpenses',
    'friendTransactions',
  ];

  const pickLatestIso = (a, b) => {
    if (!a) return b;
    if (!b) return a;
    return Date.parse(b) > Date.parse(a) ? b : a;
  };
  const gmailLastSyncedAt = pickLatestIso(localLedger?.meta?.gmailLastSyncedAt, remoteLedger?.meta?.gmailLastSyncedAt);
  const ccGmailLastSyncedAt = pickLatestIso(localLedger?.meta?.ccGmailLastSyncedAt, remoteLedger?.meta?.ccGmailLastSyncedAt);

  const merged = {
    meta: {
      isSampleData: Boolean(localLedger?.meta?.isSampleData && remoteLedger?.meta?.isSampleData),
      updatedAt:
        Date.parse(remoteTs) > Date.parse(localTs) ? remoteTs : localTs,
      ...(gmailLastSyncedAt ? { gmailLastSyncedAt } : {}),
      ...(ccGmailLastSyncedAt ? { ccGmailLastSyncedAt } : {}),
      gmailScannedCount: Math.max(
        Number(localLedger?.meta?.gmailScannedCount) || 0,
        Number(remoteLedger?.meta?.gmailScannedCount) || 0
      ),
      ccGmailScannedCount: Math.max(
        Number(localLedger?.meta?.ccGmailScannedCount) || 0,
        Number(remoteLedger?.meta?.ccGmailScannedCount) || 0
      ),
    },
    profile: preferRemoteProfile
      ? { ...(localLedger?.profile || {}), ...(remoteLedger?.profile || {}) }
      : { ...(remoteLedger?.profile || {}), ...(localLedger?.profile || {}) },
  };

  for (const col of collections) {
    const map = new Map();
    const localItems = localLedger?.[col] || [];
    const remoteItems = remoteLedger?.[col] || [];

    for (const item of localItems) {
      if (!item?.id) continue;
      map.set(item.id, { item, ts: Date.parse(item.deletedAt || item.updatedAt || localTs) || 0 });
    }
    for (const item of remoteItems) {
      if (!item?.id) continue;
      const rTs = Date.parse(item.deletedAt || item.updatedAt || remoteTs) || 0;
      const existing = map.get(item.id);
      if (!existing || rTs >= existing.ts) {
        map.set(item.id, { item, ts: rTs });
      }
    }
    merged[col] = Array.from(map.values()).map((x) => x.item);
  }

  return merged;
}

function formatLocalDateFromMs(ms) {
  const d = new Date(Number(ms));
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function normalizeRefToken(raw) {
  if (!raw) return undefined;
  const cleaned = String(raw).replace(/^#+/, '').trim().toUpperCase();
  if (cleaned.length < 5 || !/\d/.test(cleaned)) return undefined;
  return cleaned;
}

function extractTransactionIds(text) {
  const txnMatch = text.match(
    /(?:upi\s*(?:ref(?:\s*(?:no|id))?|id|txn(?:\s*id)?)|utr(?:\s*no)?|rrn|txn\s*(?:id|ref|no|#)|transaction\s*(?:id|ref(?:erence)?|no|#)|ref(?:erence)?\s*(?:no|id|#)|auth\s*code)\s*[:#.\-\s]*#?\s*([A-Z0-9\-]{6,28})/i
  );
  const slashUpiMatch = !txnMatch ? text.match(/\bUPI\/(\d{9,16})\b/i) : null;
  const transactionId = normalizeRefToken(txnMatch?.[1] || slashUpiMatch?.[1]);

  const orderMatch = text.match(
    /(?:order\s*(?:id|no|number|#)?|invoice\s*(?:id|no|#)?|ride\s*(?:id|#)?|crn|booking\s*(?:id|no|#)?)\s*[:#.\-\s]*#?\s*([A-Z0-9\-]{5,28})/i
  );
  const orderRef = normalizeRefToken(orderMatch?.[1]);
  return { transactionId, orderRef };
}

function extractTransactionAmount(combined) {
  const sanitized = combined
    // Negative discount/coupon figures (e.g. -₹50, ₹-50)
    .replace(/(?:-\s*(?:₹|rs\.?|inr)\s*[0-9,]+(?:\.[0-9]+)?|(?:₹|rs\.?|inr)\s*-\s*[0-9,]+(?:\.[0-9]+)?)/gi, ' ')
    // Balances, card limits, savings, cashbacks, rewards
    .replace(
      /(?:up\s*to|save[sd]?|discount|cashback|off|worth|avail(?:able)?\s*(?:bal(?:ance)?|limit|credit\s*limit)|avl\.?\s*(?:bal|lmt|limit)|(?:closing\s*)?bal(?:ance)?\s*(?:is)?|total\s*limit|reward\s*points?|supercoins?)\s*(?:is|of|:|\-)?\s*(?:₹|rs\.?|inr)?\s*[0-9,]+(?:\.[0-9]+)?/gi,
      ' '
    );

  const priorityMatch = sanitized.match(
    /(?:grand\s*total|order\s*total|total\s*bill|total\s*paid|amount\s*paid|net\s*(?:amount|payable)|to\s*pay|bill\s*amount|total\s*fare|you\s*paid|paid\s*(?:via|using|through)?\s*(?:upi|card|online|wallet)?|sent|txn\s*of|transaction\s*of|debited\s*(?:by|for|with|of)?|spent|charged)\s*[:\-]?\s*(?:₹|rs\.?|inr)?\s*([0-9]+(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?)/i
  );
  if (priorityMatch) return Number(priorityMatch[1].replace(/,/g, ''));

  const suffixVerbMatch = sanitized.match(
    /(?:₹|rs\.?|inr)\s*([0-9]+(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?)\s*(?:has\s*been\s*|is\s*)?(?:debited|spent|paid|deducted|charged)/i
  );
  if (suffixVerbMatch) return Number(suffixVerbMatch[1].replace(/,/g, ''));

  const totalLineMatch = sanitized.match(
    /\b(?:total|amount)\b\s*[:\-]?\s*(?:₹|rs\.?|inr)\s*([0-9]+(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?)/i
  );
  if (totalLineMatch) return Number(totalLineMatch[1].replace(/,/g, ''));

  const fallbackMatch = sanitized.match(
    /(?:₹|rs\.?|inr)\s*([0-9]+(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?)/i
  );
  return fallbackMatch ? Number(fallbackMatch[1].replace(/,/g, '')) : 0;
}

function scrubCoBrandedCards(text) {
  return String(text || '')
    .replace(/\bamazon\s*pay\s*icici(?:\s*bank)?(?:\s*credit|\s*debit)?\s*card\b/gi, ' CC_CARD ')
    .replace(/\bicici(?:\s*bank)?\s*amazon\s*pay(?:\s*credit)?\s*card\b/gi, ' CC_CARD ')
    .replace(/\bflipkart\s*axis(?:\s*bank)?(?:\s*credit)?\s*card\b/gi, ' CC_CARD ')
    .replace(/\bswiggy\s*hdfc(?:\s*bank)?(?:\s*credit)?\s*card\b/gi, ' CC_CARD ')
    .replace(/\bmyntra\s*kotak(?:\s*bank)?(?:\s*credit)?\s*card\b/gi, ' CC_CARD ')
    .replace(/\bzomato\s*(?:edition|rbl)(?:\s*credit)?\s*card\b/gi, ' CC_CARD ')
    .replace(/\b(?:airtel\s*axis|paytm\s*(?:hdfc|sbi))(?:\s*bank)?(?:\s*credit)?\s*card\b/gi, ' CC_CARD ')
    .replace(/\b(?:earn|get|unlock|unlimited)\s*\d+%\s*(?:back|cashback)\s*(?:with|on)\s*amazon\s*pay\s*icici[^\n.]*/gi, ' ');
}

function extractBankAlertPayee(scrubbedText) {
  const m = scrubbedText.match(
    /(?:\bat\b|\bto\s*vpa\b|\bto\b|\btowards\b|\bmerchant[:\s]+|\binfo[:\s\/-]+)\s*([A-Za-z0-9][A-Za-z0-9._\- &]{2,34})/i
  );
  if (!m) return '';
  return m[1]
    .replace(/\b(on|via|for|ref|upi|utr|rrn|avl|bal|date|not)\b.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseTransactionMessage({ id, sourceChannel = 'gmail', from = '', subject = '', bodyText = '', dateIso }) {
  const msgId = String(id || '');
  const sender = String(from || '').toLowerCase();
  const subj = String(subject || '');
  const body = String(bodyText || '');
  const combined = `${subj}\n${body}`;
  const lower = combined.toLowerCase();

  if (!msgId || !combined.trim()) return null;

  // 1. Reject OTPs & verification codes immediately
  if (
    /\b(otp|one[\s\-]*time\s*password|verification\s*code|do\s*not\s*share\s*this\s*(?:code|otp|pin)|login\s*code)\b/i.test(
      combined
    )
  ) {
    return null;
  }

  // 2. Reject Refunds, Cashbacks credited, Failed/Declined, Cancelled, Income Credits
  if (
    /\b(refund\s+(?:initiated|processed|credited|issued|of)|order\s+cancelled|cancellation\s+confirmed|txn\s+failed|transaction\s+(?:failed|declined)|payment\s+(?:failed|declined)|salary\s+credited|has\s+been\s+credited|credited\s+to\s+your(?:\s*bank)?\s*a\/c|credited\s+into\s+your)\b/i.test(
      combined
    )
  ) {
    return null;
  }

  // 3. Reject Credit Card Statements, Monthly Bills, Due Alerts & Card Bill Payments (incl. Amazon Pay ICICI Card & CRED)
  if (
    /cred\.club|dreamplug/i.test(sender) ||
    /\b(e[\-\s]?statement|credit\s*card\s*statement|statement\s*(?:for|of)\s*(?:your|.*card)|total\s*amount\s*due|minimum\s*amount\s*due|min\.?\s*due|payment\s*due\s*date|bill\s*(?:generated|summary)|credit\s*card\s*bill|card\s*bill\s*payment|towards\s*(?:your\s*)?(?:credit\s*card|.*card\s*(?:no|ending|xx|xxxx))|payment\s*(?:received|credited)\s*(?:for|towards)\s*(?:your\s*)?(?:icici|hdfc|axis|sbi|kotak|amazon\s*pay)?\s*credit\s*card|cred\s*(?:club\s*)?bill\s*payment)\b/i.test(
      combined
    )
  ) {
    return null;
  }

  // 4. Reject upcoming auto-debit/mandate reminders that haven't actually executed yet
  const hasDebitProof =
    /\b(debited|spent|deducted|you\s*paid|paid|sent|ordered|delivered|invoice|receipt|grand\s*total|order\s*total|total\s*bill|total\s*paid|amount\s*paid|total\s*fare|item\s*total|bill\s*details|bill\s*amount|upi\s*ref|utr|rrn)\b/i.test(
      combined
    ) || /\border\s*(?:#|no\.?|id)\s*[:#.\-\s]*[a-z0-9\-]*\d/i.test(combined);
  if (
    /\b(upcoming\s*(?:auto[\-\s]?debit|mandate|emi)|will\s*be\s*debited|sihub|e[\-\s]?mandate\s*(?:registered|upcoming))\b/i.test(
      combined
    ) &&
    !/\b(debited|spent|deducted)\b/i.test(combined)
  ) {
    return null;
  }

  // 5. Filter promotional noise unless explicit receipt/payment proof exists
  const isPromoText =
    /\b(flat\s+\d+%\s*off|up\s+to\s*\d+%\s*off|up\s+to\s*₹?\s*\d+\s*off|use\s+code|coupon\s+code|valid\s+till|order\s+now|shop\s+now|sale\s+is\s+live|ends\s+tonight|win\s+up\s+to|wishlist|price\s+drop)\b/i.test(
      combined
    );
  const hasStrongPaymentProof =
    /\b(debited|spent|upi\s*ref|utr|rrn|txn\s*id|transaction\s*id|invoice|grand\s*total|order\s*total|total\s*paid|amount\s*paid)\b/i.test(
      combined
    ) || /\border\s*(?:#|id|no\.?)\s*[:#.\-\s]*[a-z0-9\-]*\d/i.test(combined);
  if (!hasDebitProof || (isPromoText && !hasStrongPaymentProof)) {
    return null;
  }

  // 6. Scrub co-branded credit card labels BEFORE detecting merchant (prevents "Amazon Pay ICICI Card" -> Amazon spend!)
  const scrubbed = scrubCoBrandedCards(combined);

  const isDirectMerchantSender =
    sender.includes('swiggy') ||
    sender.includes('zomato') ||
    sender.includes('zepto') ||
    sender.includes('amazon') ||
    sender.includes('flipkart') ||
    sender.includes('myntra') ||
    sender.includes('rapido') ||
    sender.includes('olacabs');

  const isBankAlert =
    sourceChannel === 'sms' ||
    (!isDirectMerchantSender &&
      /\b(debited|upi|a\/c|acct|card\s+ending|xx\d{2,4}|transaction\s+alert|spent\s+on|sent\s*(?:rs|inr|₹)|utr|rrn)\b/i.test(
        combined
      ));

  // Detect merchant prioritizing sender domain -> known merchant/legal UPI names -> generic bank debit
  let merchantKey = '';
  let genericPayee = '';

  if (sender.includes('swiggy') || /\b(swiggy|swiggyupi|bundl)\b/i.test(scrubbed)) {
    merchantKey = /\binstamart\b/i.test(scrubbed) ? 'swiggy_instamart' : 'swiggy_food';
  } else if (sender.includes('zomato') || /\b(zomato|eternal\s*ltd|eternal\s*limited)\b/i.test(scrubbed)) {
    merchantKey = 'zomato';
  } else if (sender.includes('zepto') || /\b(zepto|kiranakart|geddit)\b/i.test(scrubbed)) {
    merchantKey = 'zepto';
  } else if (sender.includes('rapido') || /\b(rapido|roppen)\b/i.test(scrubbed)) {
    merchantKey = 'rapido';
  } else if (
    sender.includes('olacabs') ||
    /\b(olacabs|ola\s*(?:cabs|ride|money|electric|auto)|ani\s*technologies)\b/i.test(scrubbed) ||
    /\bola\b/i.test(scrubbed)
  ) {
    merchantKey = 'ola';
  } else if (
    sender.includes('amazon') ||
    /\b(amazon\.in|amazon\s*seller|asspl|amazon\s*order|ordered\s*on\s*amazon|amazon\s*pay\s*(?:upi|wallet|balance)|amazon)\b/i.test(
      scrubbed
    )
  ) {
    merchantKey = 'amazon';
  } else if (sender.includes('flipkart') || /\b(flipkart|ekart)\b/i.test(scrubbed)) {
    merchantKey = 'flipkart';
  } else if (sender.includes('myntra') || /\bmyntra\b/i.test(scrubbed)) {
    merchantKey = 'myntra';
  } else if (
    /\b(petrol|diesel|shell|iocl|bpcl|hpcl|indian\s*oil|bharat\s*petroleum|nayara|jio[\-\s]?bp)\b/i.test(
      scrubbed
    )
  ) {
    merchantKey = 'fuel';
  } else if (
    isBankAlert &&
    /\b(debited|spent|paid|sent|deducted|withdrawn)\b/i.test(combined) &&
    !/\b(atm\s*cash|cash\s*withdrawal|self\s*transfer)\b/i.test(combined)
  ) {
    genericPayee = extractBankAlertPayee(scrubbed);
    if (
      /\b(airtel|jio|vodafone|vi\b|bescom|electricity|broadband|fibernet|tata\s*power|bbps|billdesk|gas\s*bill)\b/i.test(
        scrubbed
      )
    ) {
      merchantKey = 'utilities';
    } else if (
      /\b(irctc|redbus|makemytrip|goibibo|indigo|air\s*india|metro|bmrcl|dmrc|fastag|toll)\b/i.test(
        scrubbed
      )
    ) {
      merchantKey = 'travel';
    } else if (genericPayee) {
      merchantKey = `bank_${normalizeName(genericPayee).slice(0, 20) || 'debit'}`;
    }
  }

  if (!merchantKey) return null;

  const amount = extractTransactionAmount(combined);
  if (!amount || Number.isNaN(amount) || amount <= 0 || amount > 500000) return null;

  const { transactionId, orderRef } = extractTransactionIds(combined);

  const date =
    dateIso && /^\d{4}-\d{2}-\d{2}/.test(dateIso)
      ? dateIso.slice(0, 10)
      : new Date().toISOString().slice(0, 10);

  const cleanSubject = subj.replace(/^(re|fwd):\s*/i, '').trim();
  const cleanTitle =
    (cleanSubject || genericPayee || '').slice(0, 72);

  // Route Food & Quick-Commerce into quickCommerceOrders
  if (
    merchantKey === 'swiggy_food' ||
    merchantKey === 'swiggy_instamart' ||
    merchantKey === 'zepto' ||
    merchantKey === 'zomato'
  ) {
    const platformMap = {
      swiggy_food: 'Swiggy Food',
      swiggy_instamart: 'Swiggy Instamart',
      zepto: 'Zepto',
      zomato: 'Zomato',
    };
    const platform = platformMap[merchantKey];
    let category =
      merchantKey === 'swiggy_instamart' || merchantKey === 'zepto'
        ? 'Groceries & Essentials'
        : 'Meals / Restaurant';
    if (/late\s*night|midnight/i.test(lower)) category = 'Late-Night Impulse';
    else if (/coffee|tea|chai|starbucks|third wave/i.test(lower)) category = 'Coffee / Beverages';
    else if (/snack|ice cream|dessert|pizza|burger/i.test(lower)) category = 'Snacks & Cravings';

    return {
      target: 'quickCommerceOrders',
      merchantKey,
      sourceChannel,
      sourceMessageId: msgId,
      orderRef,
      transactionId,
      isBankAlert,
      payload: {
        platform,
        title: cleanTitle || `${platform} ${sourceChannel === 'sms' ? 'SMS Debit' : 'Order'}`,
        category,
        amount: Math.round(amount),
        feesAndTip: 0,
        date,
        isLateNight: category === 'Late-Night Impulse',
        sourceChannel,
        sourceMessageId: msgId,
        orderRef,
        transactionId,
      },
    };
  }

  // Route Amazon, Flipkart, Myntra, Rapido, Ola, Fuel, Utilities, Travel & Verified Bank Debits into otherExpenses
  let category = 'Shopping & Other';
  let merchantLabel = genericPayee || 'Merchant';
  if (merchantKey === 'amazon') {
    category = 'Online Shopping';
    merchantLabel = 'Amazon';
  } else if (merchantKey === 'flipkart') {
    category = 'Online Shopping';
    merchantLabel = 'Flipkart';
  } else if (merchantKey === 'myntra') {
    category = 'Online Shopping';
    merchantLabel = 'Myntra';
  } else if (merchantKey === 'rapido') {
    category = 'Rides (Rapido / Ola)';
    merchantLabel = 'Rapido';
  } else if (merchantKey === 'ola') {
    category = 'Rides (Rapido / Ola)';
    merchantLabel = 'Ola';
  } else if (merchantKey === 'fuel') {
    category = 'Fuel';
    merchantLabel = 'Fuel Pump';
  } else if (merchantKey === 'utilities') {
    category = 'Utilities & Bills';
    merchantLabel = genericPayee || 'Utility Bill';
  } else if (merchantKey === 'travel') {
    category = 'Travel & Commute';
    merchantLabel = genericPayee || 'Travel';
  }

  const channelTag =
    sourceChannel === 'sms'
      ? 'Mobile SMS'
      : isBankAlert
      ? 'Bank/UPI Email'
      : 'Email Receipt';

  return {
    target: 'otherExpenses',
    merchantKey,
    sourceChannel,
    sourceMessageId: msgId,
    orderRef,
    transactionId,
    isBankAlert,
    payload: {
      title: cleanTitle || `${merchantLabel} (${channelTag})`,
      category,
      amount: Math.round(amount),
      date,
      notes: `${merchantLabel} (${channelTag})${transactionId ? ` · Txn ${transactionId}` : ''}`,
      merchant: merchantLabel,
      sourceChannel,
      sourceMessageId: msgId,
      orderRef,
      transactionId,
    },
  };
}

/**
 * Parse a Gmail order receipt or bank/UPI transaction email into a structured expense candidate.
 * Returns null if the email looks like a promo newsletter, OTP, credit card statement/bill, refund, or lacks a valid payment amount.
 * @param {object} email
 */
export function parseGmailReceiptMessage(email) {
  return parseTransactionMessage({
    id: email?.id,
    sourceChannel: 'gmail',
    from: email?.from,
    subject: email?.subject,
    bodyText: email?.bodyText,
    dateIso: email?.dateIso,
  });
}

/**
 * Parse an Android/Mobile SMS bank/UPI/merchant alert into a structured expense candidate.
 * @param {object} sms
 */
export function parseSmsTransactionMessage(sms) {
  const rawId = String(sms?.id || '');
  if (!rawId) return null;
  const sourceMessageId = rawId.startsWith('sms_') ? rawId : `sms_${rawId}`;
  const dateIso =
    sms?.dateIso && /^\d{4}-\d{2}-\d{2}/.test(sms.dateIso)
      ? sms.dateIso
      : sms?.dateMs
      ? formatLocalDateFromMs(sms.dateMs)
      : undefined;

  return parseTransactionMessage({
    id: sourceMessageId,
    sourceChannel: 'sms',
    from: sms?.address || '',
    subject: '',
    bodyText: sms?.body || '',
    dateIso,
  });
}

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

/**
 * Parse an Android SMS Backup XML (<sms address="..." date="..." body="..." />)
 * or plain text / multi-line SMS export into structured transaction candidates.
 * @param {string} rawContent
 */
export function parseSmsBackupXmlOrText(rawContent) {
  const content = String(rawContent || '').trim();
  if (!content) return { candidates: [], scannedCount: 0 };

  const candidates = [];
  if (/<sms\b/i.test(content)) {
    const tagRegex = /<sms\b([^>]*?)\/?>/gi;
    let match;
    let count = 0;
    while ((match = tagRegex.exec(content)) !== null) {
      count += 1;
      const attrs = match[1] || '';
      const getAttr = (name) => {
        const m = attrs.match(new RegExp(`\\b${name}=["']([^"']*)["']`, 'i'));
        return m ? decodeXmlEntities(m[1]) : '';
      };
      const address = getAttr('address');
      const body = getAttr('body');
      const dateMs = Number(getAttr('date')) || 0;
      const type = getAttr('type');
      // In Android Telephony XML, type="1" is received inbox SMS (skip sent drafts if type="2")
      if (type && type !== '1') continue;
      if (!body) continue;

      const parsed = parseSmsTransactionMessage({
        id: `xml_${dateMs}_${address || count}`,
        address,
        body,
        dateMs,
      });
      if (parsed) candidates.push(parsed);
    }
    return { candidates, scannedCount: count };
  }

  // Plain-text / pasted SMS lines or blank-line separated blocks
  const blocks = content
    .split(/\r?\n\s*\r?\n|\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  blocks.forEach((body, idx) => {
    let hash = 0;
    for (let i = 0; i < body.length; i += 1) {
      hash = (hash * 31 + body.charCodeAt(i)) | 0;
    }
    const dateMatch = body.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
    const parsed = parseSmsTransactionMessage({
      id: `paste_${Math.abs(hash)}_${idx}`,
      address: 'SMS',
      body,
      dateIso: dateMatch ? dateMatch[1] : new Date().toISOString().slice(0, 10),
    });
    if (parsed) candidates.push(parsed);
  });

  return { candidates, scannedCount: blocks.length };
}

function dayDiffAbs(d1, d2) {
  const t1 = Date.parse(`${d1}T00:00:00Z`);
  const t2 = Date.parse(`${d2}T00:00:00Z`);
  if (Number.isNaN(t1) || Number.isNaN(t2)) return 999;
  return Math.abs(Math.round((t1 - t2) / 86400000));
}

function inferMerchantKeyFromExisting(item, target) {
  if (target === 'quickCommerceOrders') {
    if (item.platform === 'Swiggy Food') return 'swiggy_food';
    if (item.platform === 'Swiggy Instamart') return 'swiggy_instamart';
    if (item.platform === 'Zepto') return 'zepto';
    if (item.platform === 'Zomato') return 'zomato';
  }
  const text = `${item.merchant || ''} ${item.title || ''} ${item.notes || ''}`.toLowerCase();
  if (text.includes('amazon')) return 'amazon';
  if (text.includes('flipkart')) return 'flipkart';
  if (text.includes('myntra')) return 'myntra';
  if (text.includes('rapido')) return 'rapido';
  if (text.includes('ola')) return 'ola';
  if (item.category === 'Fuel') return 'fuel';
  if (item.category === 'Utilities & Bills') return 'utilities';
  if (item.category === 'Travel & Commute') return 'travel';
  return normalizeName(item.merchant || item.category || '');
}

/**
 * Deduplicate parsed Gmail + Mobile SMS receipt & bank-alert candidates against existing ledger items
 * (including soft-deleted tombstones so deleted items are never re-imported) and against each other.
 * Uses sourceMessageId, transactionId (UTR/UPI Ref/Txn ID), orderRef, and ±1 day + amount + merchant match.
 * Prefers rich Merchant Receipts over generic Bank/UPI alerts / SMS when both represent the same purchase.
 * @param {Array} candidates
 * @param {object} existingLedger
 */
export function deduplicateImportedTransactions(candidates = [], existingLedger = {}) {
  const existingQc = existingLedger?.quickCommerceOrders || [];
  const existingExp = existingLedger?.otherExpenses || [];

  const seenMsgIds = new Set();
  const seenTxnIds = new Set();
  const seenOrderRefs = new Set();
  const existingSignatures = [];

  for (const item of existingQc) {
    if (item.sourceMessageId) seenMsgIds.add(item.sourceMessageId);
    if (item.transactionId) seenTxnIds.add(String(item.transactionId).toUpperCase());
    if (item.orderRef) seenOrderRefs.add(String(item.orderRef).toUpperCase());
    existingSignatures.push({
      target: 'quickCommerceOrders',
      merchantKey: inferMerchantKeyFromExisting(item, 'quickCommerceOrders'),
      amount: Math.round(Number(item.amount) || 0),
      date: item.date,
      payload: item,
    });
  }
  for (const item of existingExp) {
    if (item.sourceMessageId) seenMsgIds.add(item.sourceMessageId);
    if (item.transactionId) seenTxnIds.add(String(item.transactionId).toUpperCase());
    if (item.orderRef) seenOrderRefs.add(String(item.orderRef).toUpperCase());
    existingSignatures.push({
      target: 'otherExpenses',
      merchantKey: inferMerchantKeyFromExisting(item, 'otherExpenses'),
      amount: Math.round(Number(item.amount) || 0),
      date: item.date,
      payload: item,
    });
  }

  // Sort merchant receipts BEFORE bank/SMS alerts so direct receipts win when both exist
  const sorted = [...candidates].sort((a, b) => Number(a.isBankAlert) - Number(b.isBankAlert));

  const uniqueQuickCommerce = [];
  const uniqueOtherExpenses = [];
  let skippedDuplicates = 0;

  for (const cand of sorted) {
    if (!cand || !cand.payload) continue;
    const normTxnId = cand.transactionId ? String(cand.transactionId).toUpperCase() : '';
    const normOrderRef = cand.orderRef ? String(cand.orderRef).toUpperCase() : '';

    if (seenMsgIds.has(cand.sourceMessageId)) {
      skippedDuplicates += 1;
      continue;
    }
    if (normTxnId && seenTxnIds.has(normTxnId)) {
      skippedDuplicates += 1;
      continue;
    }
    if (normOrderRef && seenOrderRefs.has(normOrderRef)) {
      skippedDuplicates += 1;
      continue;
    }

    const candAmt = Math.round(Number(cand.payload.amount) || 0);
    const candDate = cand.payload.date;
    const nearMatch = existingSignatures.find(
      (sig) =>
        sig.target === cand.target &&
        sig.amount === candAmt &&
        (sig.merchantKey === cand.merchantKey ||
          (sig.merchantKey.startsWith('swiggy') && cand.merchantKey.startsWith('swiggy')) ||
          (normTxnId && sig.payload?.transactionId && String(sig.payload.transactionId).toUpperCase() === normTxnId)) &&
        dayDiffAbs(sig.date, candDate) <= 1
    );

    if (nearMatch) {
      // Carry forward transactionId onto newly accepted batch receipt if it lacked one
      if (normTxnId && nearMatch.payload && !nearMatch.payload.transactionId) {
        nearMatch.payload.transactionId = normTxnId;
        seenTxnIds.add(normTxnId);
      }
      skippedDuplicates += 1;
      continue;
    }

    seenMsgIds.add(cand.sourceMessageId);
    if (normTxnId) seenTxnIds.add(normTxnId);
    if (normOrderRef) seenOrderRefs.add(normOrderRef);
    existingSignatures.push({
      target: cand.target,
      merchantKey: cand.merchantKey,
      amount: candAmt,
      date: candDate,
      payload: cand.payload,
    });

    if (cand.target === 'quickCommerceOrders') {
      uniqueQuickCommerce.push(cand.payload);
    } else {
      uniqueOtherExpenses.push(cand.payload);
    }
  }

  return {
    uniqueQuickCommerce,
    uniqueOtherExpenses,
    skippedDuplicates,
  };
}

/**
 * Parse a Gmail Credit Card Statement / Bill / Due Alert email for selective import in Liabilities.
 * Extracts bank/card hint, last 4 digits, total amount due, minimum due, billing month, and due date.
 * @param {object} email
 */
const FULL_MONTH_MAP = {
  jan: '01', january: '01',
  feb: '02', february: '02',
  mar: '03', march: '03',
  apr: '04', april: '04',
  may: '05',
  jun: '06', june: '06',
  jul: '07', july: '07',
  aug: '08', august: '08',
  sep: '09', sept: '09', september: '09',
  oct: '10', october: '10',
  nov: '11', november: '11',
  dec: '12', december: '12',
};

/**
 * Parse a Gmail Credit Card Statement / Bill / Due Alert email for selective import in Liabilities.
 * Matches against the user's Saved Credit Card Directory (last 4 digits & bank hint), extracts
 * statement billing month ("Statement for November/December"), and avoids small surcharge/fee noise.
 * @param {object} email
 * @param {Array} [savedCards]
 */
export function parseGmailCreditCardBill(email, savedCards = []) {
  const id = String(email?.id || '');
  const from = String(email?.from || '');
  const subject = String(email?.subject || '');
  const bodyText = String(email?.bodyText || '');
  const combined = `${subject}\n${bodyText}`;
  if (!id || !combined.trim()) return null;

  if (
    /\b(otp|verification\s*code|transaction\s*alert|spent\s*(?:rs|inr|₹)|has\s*been\s*used\s*at|debited\s*(?:at|for|to)|reward\s*points?|emi\s*conversion\s*offer|cashback\s*credited|upgrade\s*your\s*card|limit\s*enhancement|fuel\s*surcharge)\b/i.test(
      subject
    )
  ) {
    return null;
  }

  const isCredEmail = /cred\.club|dreamplug|cred\s*protect/i.test(`${from}\n${combined}`);
  const isCredPayment =
    isCredEmail &&
    /\b(payment\s*confirmation|payment\s*was\s*successful|amount\s*paid|credited\s*to\s*card)\b/i.test(combined);
  const isStatement =
    /\b(e[\-\s]?statement|credit\s*card\s*statement|monthly\s*statement|statement\s*(?:for|of)\s*(?:the\s*month|your|[^\n]{0,30}card|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)|latest\s*statement\s*detected|total\s*(?:amount\s*)?due|minimum\s*(?:amount\s*)?due|credit\s*card\s*bill|bill\s*(?:generated|summary|amount)|payment\s*due\s*date)\b/i.test(
      combined
    );
  const isBankPaymentConfirm =
    !isCredEmail &&
    /\b(payment\s*(?:of\s*(?:₹|rs\.?|inr)[^\n]*?)?(?:received|credited)\s*(?:for|towards)|thank\s*you\s*for\s*your\s*payment\s*towards)\b/i.test(
      combined
    );
  if ((!isStatement && !isCredPayment) || isBankPaymentConfirm) return null;

  const last4Match = combined.match(
    /(?:ending(?:\s*(?:with|in))?\s*[*xX•\-]*|\bcard\s*(?:no\.?|number|#)?\s*[:\-]?\s*(?:\d{4,6}[*xX•]+|[*xX•\-]+)?|(?:x{2,}|\*{2,}|•{2,})\s*[\-]?)\s*([0-9]{4})\b/i
  );
  const cardLast4 = last4Match ? last4Match[1] : undefined;

  let matchedSavedCard = null;
  if (Array.isArray(savedCards) && savedCards.length > 0) {
    if (cardLast4) {
      matchedSavedCard = savedCards.find((c) => String(c.last4 || '').trim() === cardLast4) || null;
    }
    if (!matchedSavedCard) {
      matchedSavedCard =
        savedCards.find(
          (c) =>
            (c.last4 && new RegExp(`(?:x|\\*|•|ending\\s*|\\b)[*xX•\\s\\-]*${c.last4}\\b`, 'i').test(combined)) ||
            (c.bankName && new RegExp(`\\b${c.bankName.trim()}\\b`, 'i').test(combined))
        ) || null;
    }
  }
  const effectiveLast4 = matchedSavedCard?.last4 || cardLast4;

  const cleanedForAmounts = combined
    .replace(/\b(?:over\s*)?(?:₹|rs\.?|inr)?\s*[0-9,]+(?:\.[0-9]+)?\s*(?:cr|crore|crores|lakh|lakhs)\b/gi, ' ')
    .replace(
      /(?:fuel\s*surcharge|surcharge\s*waiver|late\s*(?:payment\s*)?fee|annual\s*fee|joining\s*fee|gst|igst|reward\s*points?|cashback|save\s*up\s*to)\s*[:\-]?\s*(?:₹|rs\.?|inr)?\s*[0-9,]+(?:\.[0-9]+)?/gi,
      ' '
    );

  // CRED amount paid & CRED Protect statement table amount
  let credAmount = 0;
  if (isCredEmail) {
    const credPaidMatch = cleanedForAmounts.match(
      /amount\s*paid\s*(?:\((?:in\s*)?(?:₹|rs\.?|inr)\))?\s*(?:[:\-]+\s*)?(?:₹|rs\.?|inr)\s*([0-9]+(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?)/i
    );
    const credProtectStmtMatch = cleanedForAmounts.match(
      /latest\s*statement\s*detected[\s\S]{0,140}?\b\d{1,2}(?:st|nd|rd|th)?\s+[a-z]+,?\s*20\d{2}\s+(?:₹|rs\.?|inr)?\s*([0-9]+(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?)/i
    );
    credAmount = credPaidMatch
      ? Number(credPaidMatch[1].replace(/,/g, ''))
      : credProtectStmtMatch
      ? Number(credProtectStmtMatch[1].replace(/,/g, ''))
      : 0;
  }

  const totalLabelMatch = cleanedForAmounts.match(
    /(?:total\s*(?:amount\s*)?due|total\s*outstanding|net\s*amount\s*due|total\s*payment\s*due|statement\s*(?:amount|balance|total)|current\s*total\s*due|bill\s*amount)\s*(?:\((?:in\s*)?(?:₹|rs\.?|inr)\))?\s*(?:[:\-*]+\s*(?:₹|rs\.?|inr)?|(?:₹|rs\.?|inr))\s*([0-9]+(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?)/i
  );

  const minMatch = cleanedForAmounts.match(
    /(?:minimum\s*(?:amount\s*)?due|min\.?\s*(?:amount\s*)?due|mad)\s*(?:\((?:in\s*)?(?:₹|rs\.?|inr)\))?\s*(?:[:\-*]+\s*(?:₹|rs\.?|inr)?|(?:₹|rs\.?|inr))\s*([0-9]+(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?)/i
  );

  let tableTotal = 0;
  let tableMin = 0;
  if (!totalLabelMatch && credAmount <= 0) {
    const tableBlockMatch = cleanedForAmounts.match(
      /total\s*(?:amount\s*)?due[\s\S]{0,180}?(?:minimum\s*(?:amount\s*)?due|due\s*date)[\s\S]{0,240}/i
    );
    if (tableBlockMatch) {
      let nums = [...tableBlockMatch[0].matchAll(/(?:₹|rs\.?|inr)\s*([0-9]+(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?)/gi)]
        .map((m) => Number(m[1].replace(/,/g, '')))
        .filter((n) => n >= 100 && n <= 2500000);
      if (nums.length === 0 && /\((?:in\s*)?(?:₹|rs\.?|inr)\)/i.test(tableBlockMatch[0])) {
        nums = [...tableBlockMatch[0].matchAll(/\b([0-9]{1,2}(?:,[0-9]{2,3})+(?:\.[0-9]{1,2})?|[0-9]{3,7}\.[0-9]{2})\b/g)]
          .map((m) => Number(m[1].replace(/,/g, '')))
          .filter((n) => n >= 100 && n <= 2500000);
      }
      if (nums.length >= 2) {
        tableTotal = Math.max(nums[0], nums[1]);
        tableMin = Math.min(nums[0], nums[1]);
      } else if (nums.length === 1) {
        tableTotal = nums[0];
      }
    }
  }

  let statementAmount =
    credAmount > 0
      ? credAmount
      : totalLabelMatch
      ? Number(totalLabelMatch[1].replace(/,/g, ''))
      : tableTotal;
  let minimumDue = minMatch ? Number(minMatch[1].replace(/,/g, '')) : tableMin;

  if (Number.isNaN(statementAmount) || statementAmount < 100 || statementAmount > 2500000) {
    statementAmount = 0;
  }
  if (!minimumDue && statementAmount > 0) {
    minimumDue = Math.round(statementAmount * 0.05);
  }
  if (minimumDue > statementAmount && statementAmount > 0) {
    const tmp = statementAmount;
    statementAmount = minimumDue;
    minimumDue = tmp;
  }

  const amountInPdf = statementAmount === 0;
  if (amountInPdf && !matchedSavedCard && !effectiveLast4) {
    return null;
  }

  let cardHint = matchedSavedCard?.cardName || 'Credit Card';
  if (!matchedSavedCard) {
    if (/amazon\s*pay\s*icici/i.test(combined)) cardHint = 'Amazon Pay ICICI';
    else if (/flipkart\s*axis/i.test(combined)) cardHint = 'Flipkart Axis';
    else if (/swiggy\s*hdfc/i.test(combined)) cardHint = 'Swiggy HDFC';
    else if (/idfc/i.test(combined)) cardHint = 'IDFC Credit Card';
    else if (/icici/i.test(combined) || /icici/i.test(from)) cardHint = 'ICICI Credit Card';
    else if (/hdfc/i.test(combined) || /hdfc/i.test(from)) cardHint = 'HDFC Credit Card';
    else if (/axis/i.test(combined) || /axis/i.test(from)) cardHint = 'Axis Credit Card';
    else if (/sbi/i.test(combined) || /sbi/i.test(from)) cardHint = 'SBI Credit Card';
    else if (/kotak/i.test(combined) || /kotak/i.test(from)) cardHint = 'Kotak Credit Card';
    else if (/amex|american\s*express/i.test(combined)) cardHint = 'Amex Credit Card';
  }

  const dateIso =
    email?.dateIso && /^\d{4}-\d{2}-\d{2}/.test(email.dateIso)
      ? email.dateIso.slice(0, 10)
      : new Date().toISOString().slice(0, 10);

  let billingMonth = dateIso.slice(0, 7);
  const credStmtDateMatch = combined.match(
    /latest\s*statement\s*detected[\s\S]{0,80}?(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s*,?\s*(20\d{2})?/i
  );
  const stmtMonthMatch = combined.match(
    /(?:statement\s*(?:for(?:\s*the\s*month\s*of)?|period|month)|bill\s*for)\s*[:\-]?\s*(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b(?:\s*['\-,\s]*(\d{2,4}))?/i
  );
  if (credStmtDateMatch) {
    const mm = FULL_MONTH_MAP[credStmtDateMatch[2].toLowerCase()];
    const yr = credStmtDateMatch[3] || dateIso.slice(0, 4);
    if (mm) billingMonth = `${yr}-${mm}`;
  } else if (stmtMonthMatch) {
    const mm = FULL_MONTH_MAP[stmtMonthMatch[1].toLowerCase()];
    let yr = dateIso.slice(0, 4);
    if (stmtMonthMatch[2]) {
      yr = stmtMonthMatch[2].length === 2 ? `20${stmtMonthMatch[2]}` : stmtMonthMatch[2];
    } else if (mm) {
      const emailMm = Number(dateIso.slice(5, 7));
      if (Number(mm) > emailMm + 1) {
        yr = String(Number(yr) - 1);
      }
    }
    if (mm) billingMonth = `${yr}-${mm}`;
  }

  let dueDate = dateIso;
  const dueIsoMatch = combined.match(/due\s*(?:date|by|on)\s*[:\-]?\s*(20\d{2}-\d{2}-\d{2})/i);
  const dueDmyMatch = combined.match(
    /due\s*(?:date|by|on)\s*[:\-]?\s*(\d{2})[\/\-](\d{2})[\/\-](20\d{2})/i
  );
  const dueWordMatch = combined.match(
    /due\s*(?:date|by|on)\s*[:\-]?\s*(\d{1,2})\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s*,?\s*(20\d{2})/i
  );
  const credPayDateMatch = isCredPayment
    ? combined.match(
        /payment\s*date\s*[:\-]?\s*(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2}),?\s*(20\d{2})/i
      )
    : null;
  if (credPayDateMatch) {
    const mStr = FULL_MONTH_MAP[credPayDateMatch[1].toLowerCase()] || '01';
    const dStr = String(Number(credPayDateMatch[2])).padStart(2, '0');
    dueDate = `${credPayDateMatch[3]}-${mStr}-${dStr}`;
  } else if (dueIsoMatch) {
    dueDate = dueIsoMatch[1];
  } else if (dueDmyMatch) {
    dueDate = `${dueDmyMatch[3]}-${dueDmyMatch[2]}-${dueDmyMatch[1]}`;
  } else if (dueWordMatch) {
    const dStr = String(Number(dueWordMatch[1])).padStart(2, '0');
    const mStr = FULL_MONTH_MAP[dueWordMatch[2].toLowerCase()] || '01';
    dueDate = `${dueWordMatch[3]}-${mStr}-${dStr}`;
  } else {
    const dt = new Date(`${dateIso}T00:00:00Z`);
    if (!Number.isNaN(dt.getTime())) {
      dt.setUTCDate(dt.getUTCDate() + 18);
      dueDate = dt.toISOString().slice(0, 10);
    }
  }

  return {
    sourceMessageId: id,
    cardHint: effectiveLast4 && !cardHint.includes(effectiveLast4) ? `${cardHint} (••${effectiveLast4})` : cardHint,
    cardLast4: effectiveLast4,
    matchedSavedCardId: matchedSavedCard?.id,
    statementAmount,
    minimumDue,
    amountInPdf,
    isPaid: isCredPayment,
    paymentSource: isCredEmail ? 'CRED' : 'Bank Statement',
    billingMonth,
    dueDate,
    subject: subject.replace(/^(re|fwd):\s*/i, '').trim().slice(0, 72),
  };
}

function getCcIdentityKey(billOrCand) {
  const last4 = String(billOrCand?.cardLast4 || '').trim();
  if (/^\d{4}$/.test(last4)) return `last4:${last4}`;
  const savedId = billOrCand?.matchedSavedCardId || billOrCand?.savedCardId;
  if (savedId) return `saved:${String(savedId)}`;
  const rawName = String(billOrCand?.cardName || billOrCand?.cardHint || '').replace(/\(••\d{4}\)/g, '');
  return `name:${normalizeName(rawName) || 'card'}`;
}

function selectActiveCycleBills(creditCardBills = []) {
  const byCard = new Map();
  for (const b of creditCardBills) {
    if (!b || b.deletedAt) continue;
    const key = getCcIdentityKey(b);
    const prev = byCard.get(key);
    if (!prev) {
      byCard.set(key, b);
      continue;
    }
    const prevMonth = String(prev.billingMonth || '');
    const currMonth = String(b.billingMonth || '');
    if (currMonth > prevMonth) {
      byCard.set(key, b);
    } else if (currMonth === prevMonth) {
      const prevAmt = Number(prev.statementAmount) || 0;
      const currAmt = Number(b.statementAmount) || 0;
      if (currAmt > 0 && prevAmt === 0) {
        byCard.set(key, b);
      } else if (currAmt === prevAmt && b.isPaid && !prev.isPaid) {
        byCard.set(key, b);
      } else if (currAmt > prevAmt) {
        byCard.set(key, b);
      }
    }
  }
  return [...byCard.values()];
}

/**
 * Deduplicate Gmail CC statement / CRED payment candidates against each other (merging
 * same card + same billingMonth, preferring real amount > ₹0 PDF placeholders and propagating isPaid)
 * and against existing ledger creditCardBills (returning upgrade targets instead of duplicates).
 */
export function deduplicateCreditCardCandidates(candidates = [], existingBills = []) {
  const mergedMap = new Map();

  for (const c of candidates) {
    if (!c) continue;
    const cardKey = getCcIdentityKey(c);
    const cycleKey = `${cardKey}|${c.billingMonth || ''}`;
    const existing = mergedMap.get(cycleKey);
    if (!existing) {
      mergedMap.set(cycleKey, { ...c });
      continue;
    }
    // Prefer real statementAmount > 0 over PDF-only ₹0 placeholder
    const keepNewAmt = (c.statementAmount || 0) > 0 && ((existing.statementAmount || 0) === 0 || (c.isPaid && !existing.isPaid));
    const best = keepNewAmt ? { ...c } : { ...existing };
    best.isPaid = Boolean(existing.isPaid || c.isPaid);
    if (!best.cardLast4) best.cardLast4 = existing.cardLast4 || c.cardLast4;
    if (!best.matchedSavedCardId) best.matchedSavedCardId = existing.matchedSavedCardId || c.matchedSavedCardId;
    if (best.isPaid && (c.paymentSource === 'CRED' || existing.paymentSource === 'CRED')) {
      best.paymentSource = 'CRED';
    }
    if ((best.statementAmount || 0) > 0) best.amountInPdf = false;
    mergedMap.set(cycleKey, best);
  }

  const activeExisting = existingBills.filter((b) => b && !b.deletedAt);
  const knownMsgIds = new Set(existingBills.map((b) => b?.sourceMessageId).filter(Boolean));
  const results = [];

  for (const cand of mergedMap.values()) {
    if (cand.sourceMessageId && knownMsgIds.has(cand.sourceMessageId)) {
      continue;
    }
    const candKey = getCcIdentityKey(cand);
    const matchingExisting = activeExisting.find(
      (b) => getCcIdentityKey(b) === candKey && String(b.billingMonth || '') === String(cand.billingMonth || '')
    );

    if (matchingExisting) {
      const exAmt = Number(matchingExisting.statementAmount) || 0;
      const candAmt = Number(cand.statementAmount) || 0;
      const needsAmtUpgrade = exAmt === 0 && candAmt > 0;
      const needsPaidUpgrade = !matchingExisting.isPaid && Boolean(cand.isPaid);
      if (needsAmtUpgrade || needsPaidUpgrade) {
        results.push({
          ...cand,
          existingBillIdToUpdate: matchingExisting.id,
        });
      }
      // Otherwise skip — this card + billingMonth is already accurately tracked!
      continue;
    }

    results.push(cand);
  }

  return results;
}

/**
 * Find redundant duplicate (same card + billingMonth) and ₹0 auto-imported placeholder bill IDs
 * so the user can clean stale duplicates in one click.
 */
export function findDuplicateCreditCardBillIds(creditCardBills = []) {
  const active = creditCardBills.filter((b) => b && !b.deletedAt);
  const byCycle = new Map();
  const toDelete = [];

  for (const b of active) {
    const cycleKey = `${getCcIdentityKey(b)}|${b.billingMonth || ''}`;
    const list = byCycle.get(cycleKey) || [];
    list.push(b);
    byCycle.set(cycleKey, list);
  }

  for (const list of byCycle.values()) {
    // Score each row: non-zero amount > 0 first, paid status, higher amount, non-zero friend share
    const ranked = [...list].sort((a, b) => {
      const aHas = (Number(a.statementAmount) || 0) > 0 ? 1 : 0;
      const bHas = (Number(b.statementAmount) || 0) > 0 ? 1 : 0;
      if (bHas !== aHas) return bHas - aHas;
      if (Boolean(b.isPaid) !== Boolean(a.isPaid)) return Number(Boolean(b.isPaid)) - Number(Boolean(a.isPaid));
      const amtDiff = (Number(b.statementAmount) || 0) - (Number(a.statementAmount) || 0);
      if (amtDiff !== 0) return amtDiff;
      return String(b.updatedAt || b.id).localeCompare(String(a.updatedAt || a.id));
    });

    const keeper = ranked[0];
    if (keeper && (Number(keeper.statementAmount) || 0) === 0 && keeper.sourceMessageId) {
      toDelete.push(keeper.id);
    }
    for (let i = 1; i < ranked.length; i += 1) {
      toDelete.push(ranked[i].id);
    }
  }

  return toDelete;
}

const INSURER_PATTERNS = [
  ['HDFC ERGO', /\bhdfc\s*ergo\b/i],
  ['HDFC Life', /\bhdfc\s*life\b/i],
  ['ICICI Lombard', /\bicici\s*lombard\b/i],
  ['ICICI Prudential', /\bicici\s*pru(?:dential)?\b/i],
  ['Star Health', /\bstar\s*health\b/i],
  ['Care Health', /\bcare\s*health\b|\breligare\b/i],
  ['Niva Bupa', /\bniva\s*bupa\b|\bmax\s*bupa\b/i],
  ['SBI Life', /\bsbi\s*life\b/i],
  ['SBI General', /\bsbi\s*general\b/i],
  ['Tata AIG', /\btata\s*aig\b/i],
  ['Tata AIA', /\btata\s*aia\b/i],
  ['Bajaj Allianz', /\bbajaj\s*allianz\b/i],
  ['Go Digit', /\b(?:go\s*)?digit\b/i],
  ['Acko', /\backo\b/i],
  ['Kotak General / Life', /\bkotak\s*(?:mahindra\s*)?(?:general|life)\b/i],
  ['Chola MS', /\bchola(?:mandalam)?\s*ms\b/i],
  ['ManipalCigna', /\bmanipal\s*cigna\b/i],
  ['Aditya Birla', /\baditya\s*birla\b/i],
  ['LIC of India', /\b(?:lic\s*of\s*india|life\s*insurance\s*corporation)\b/i],
  ['New India Assurance', /\bnew\s*india\s*assurance\b/i],
  ['United India Insurance', /\bunited\s*india\b/i],
];

function parseIndianPolicyDate(raw) {
  const txt = String(raw || '').trim();
  if (!txt) return '';

  const iso = txt.match(/\b(20\d{2}|19\d{2})-(\d{2})-(\d{2})\b/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  const dmy = txt.match(/\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](20\d{2}|19\d{2})\b/);
  if (dmy) {
    const dd = Number(dmy[1]);
    const mm = Number(dmy[2]);
    const yyyy = dmy[3];
    if (dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12) {
      return `${yyyy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
    }
  }

  const word = txt.match(
    /\b(\d{1,2})(?:st|nd|rd|th)?[\s\-]+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)[,\s\-]*(20\d{2}|19\d{2})\b/i
  );
  if (word) {
    const dd = String(Number(word[1])).padStart(2, '0');
    const mm = FULL_MONTH_MAP[word[2].toLowerCase()];
    if (mm) return `${word[3]}-${mm}-${dd}`;
  }
  return '';
}

function parseAmountValue(rawStr) {
  const num = Number(String(rawStr || '').replace(/,/g, ''));
  return Number.isFinite(num) && num > 0 ? num : 0;
}

/**
 * Extract structured Indian insurance policy details from PDF/OCR/pasted text
 * while separating Total Premium (incl. GST) vs Base Premium vs Sum Insured vs Loan Amount.
 * @param {string} rawText
 * @param {Array} [existingLoans]
 */
export function parseInsurancePolicyText(rawText, existingLoans = []) {
  const text = String(rawText || '').replace(/\r/g, '\n');
  const normSpace = text.replace(/\s+/g, ' ').trim();
  if (!normSpace) {
    return {
      policyName: '',
      insurerName: '',
      category: 'Health',
      sumInsured: 0,
      billedAmount: 0,
      frequency: 'annual',
      startDate: '',
      expiryDate: '',
      nextDueDate: null,
      isAutoRenew: true,
      policyNumber: '',
      nomineeName: '',
      linkedLiabilityOrAsset: '',
      isAssignedToLender: false,
      taxDeductibleAmount: 0,
      waitingPeriodNotes: '',
      lowConfidenceFields: ['policyName', 'billedAmount', 'sumInsured', 'startDate', 'expiryDate', 'nomineeName'],
      rawTextMatched: false,
    };
  }

  // 1. Insurer Detection
  let insurerName = '';
  for (const [label, rx] of INSURER_PATTERNS) {
    if (rx.test(text)) {
      insurerName = label;
      break;
    }
  }

  // 2. Policy Name Detection
  let policyName = '';
  const prodMatch = text.match(
    /(?:plan\s*name|product\s*name|policy\s*name|scheme\s*name)\s*[:\-]+\s*([^\n]{3,75})/i
  );
  if (prodMatch) {
    policyName = prodMatch[1].replace(/\s+/g, ' ').trim();
  } else {
    const knownPlanMatch = text.match(
      /\b(sarv\s*suraksha(?:\s*plus)?|optima\s*(?:secure|restore)|health\s*(?:shield|companion|premia|assure)|group\s*credit\s*protect(?:ion)?|home\s*credit\s*assure|click\s*2\s*protect(?:\s*super)?|iProtect\s*smart|jeevan\s*(?:anand|umang|labh)|saral\s*jeevan\s*bima|arogya\s*sanjeevani)\b/i
    );
    if (knownPlanMatch) {
      policyName = insurerName ? `${insurerName} ${knownPlanMatch[1].trim()}` : knownPlanMatch[1].trim();
    } else if (insurerName) {
      policyName = `${insurerName} Protection Plan`;
    }
  }

  // 3. Category Classification
  let category = 'Health';
  if (/credit\s*protect|loan\s*protect|sarv\s*suraksha|emi\s*protect|master\s*policyholder|hypothecat/i.test(text)) {
    category = 'Loan / Credit Protection';
  } else if (/critical\s*illness/i.test(text)) {
    category = 'Critical Illness';
  } else if (/personal\s*accident|accidental\s*death/i.test(text)) {
    category = 'Personal Accident';
  } else if (/two[\s\-]?wheeler|motor\s*(?:package|secure)|private\s*car|\bidv\b|chassis\s*no|registration\s*no/i.test(text)) {
    category = 'Motor / Vehicle';
  } else if (/cyber\s*(?:safe|shield|insurance)|fraud\s*protect/i.test(text)) {
    category = 'Cyber / Fraud';
  } else if (/endowment|ulip|unit\s*linked|money\s*back|jeevan\s*(?:anand|umang|labh)|maturity\s*benefit/i.test(text)) {
    category = 'Endowment/ULIP';
  } else if (/home\s*(?:shield|protect|insurance)|property\s*insurance|bharat\s*griha/i.test(text)) {
    category = 'Home / Property';
  } else if (/term\s*(?:life|plan|assurance)|click\s*2\s*protect|iprotect|jeevan\s*amar/i.test(text)) {
    category = 'Term Life';
  } else if (/health|mediclaim|hospitalization|80d|arogya/i.test(text)) {
    category = 'Health';
  }

  // 4. Separate Sum Insured vs Total Premium (incl. GST) vs Base Premium vs 80D Tax Amount
  const sumInsuredMatch = text.match(
    /(?:sum\s*(?:insured|assured)|total\s*cover(?:age)?|policy\s*coverage|benefit\s*cover|base\s*sum\s*insured|\bidv\b(?:\s*\(insured\s*declared\s*value\))?)(?:\s*\([^)]{1,35}\))?\s*[:\-]?\s*(?:₹|rs\.?|inr)?\s*([0-9]+(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?)/i
  );
  const sumInsured = sumInsuredMatch ? parseAmountValue(sumInsuredMatch[1]) : 0;

  const totalPremMatch = text.match(
    /(?:total\s*(?:premium(?:\s*(?:paid|payable|amount))?|amount\s*(?:paid|payable))|gross\s*premium|final\s*premium|premium\s*(?:inclusive|incl\.?)\s*of\s*(?:gst|tax(?:es)?)|total\s*bill(?:ed)?\s*amount)(?:\s*\([^)]{1,35}\))?\s*[:\-]?\s*(?:₹|rs\.?|inr)?\s*([0-9]+(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?)/i
  );
  const basePremMatch = text.match(
    /(?:base|basic|net|installment)\s*premium(?:\s*\([^)]{1,35}\))?\s*[:\-]?\s*(?:₹|rs\.?|inr)?\s*([0-9]+(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?)/i
  );
  const genericPremMatch = !totalPremMatch && !basePremMatch
    ? text.match(
        /(?:premium\s*(?:paid|amount)|annual\s*premium|single\s*premium)(?:\s*\([^)]{1,35}\))?\s*[:\-]?\s*(?:₹|rs\.?|inr)?\s*([0-9]+(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?)/i
      )
    : null;

  const billedAmount = totalPremMatch
    ? parseAmountValue(totalPremMatch[1])
    : genericPremMatch
    ? parseAmountValue(genericPremMatch[1])
    : basePremMatch
    ? parseAmountValue(basePremMatch[1])
    : 0;
  const basePremium = basePremMatch ? parseAmountValue(basePremMatch[1]) : undefined;

  const taxMatch = text.match(
    /(?:section\s*80\s*[dc]|eligible\s*(?:for\s*)?80\s*[dc]|tax\s*(?:deduct(?:ible|ion)|certificate)\s*(?:amount|under\s*80\s*[dc])?)\s*[:\-]?\s*(?:₹|rs\.?|inr)?\s*([0-9]+(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?)/i
  );
  const taxDeductibleAmount = taxMatch ? parseAmountValue(taxMatch[1]) : 0;

  // 5. Dates (Start Date, Expiry Date, Next Due Date)
  const startMatch = text.match(
    /(?:policy\s*(?:start|inception|commencement)\s*date|risk\s*(?:start|commencement)\s*date|period\s*of\s*insurance\s*from|valid\s*from|effective\s*from|cover\s*start\s*date)\s*[:\-]?\s*([^\n]{6,28})/i
  );
  const expiryMatch = text.match(
    /(?:policy\s*(?:end|expiry|expiration|maturity)\s*date|cover\s*end\s*date|valid\s*(?:till|up\s*to|upto|to)|expiry\s*date|\bto\s*[:\-]?\s*(?=\d))\s*[:\-]?\s*([^\n]{6,28})/i
  );
  const nextDueMatch = text.match(
    /(?:next\s*(?:premium\s*)?due\s*date|renewal\s*due\s*date|premium\s*due\s*date)\s*[:\-]?\s*([^\n]{6,28})/i
  );

  // Also check inline range "from DD/MM/YYYY to DD/MM/YYYY"
  const rangeMatch = text.match(
    /\bfrom\s+(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{4}|\d{1,2}(?:st|nd|rd|th)?\s+[a-z]+[,\s]*\d{4})\s+(?:to|till|-)\s+(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{4}|\d{1,2}(?:st|nd|rd|th)?\s+[a-z]+[,\s]*\d{4})/i
  );

  let startDate = startMatch ? parseIndianPolicyDate(startMatch[1]) : '';
  let expiryDate = expiryMatch ? parseIndianPolicyDate(expiryMatch[1]) : '';
  if (rangeMatch) {
    if (!startDate) startDate = parseIndianPolicyDate(rangeMatch[1]);
    if (!expiryDate) expiryDate = parseIndianPolicyDate(rangeMatch[2]);
  }
  let nextDueDate = nextDueMatch ? parseIndianPolicyDate(nextDueMatch[1]) : null;

  // 6. Frequency & Span Detection (> 366 days -> Single / Multi-Year)
  const durationDays =
    startDate && expiryDate ? computePolicyDurationDays(startDate, expiryDate, 'annual') : 0;

  let frequency = 'annual';
  if (/premium\s*frequency\s*[:\-]?\s*single|single\s*(?:premium|pay)|one[\s\-]?time\s*(?:paid|premium)?|paid[\s\-]?up/i.test(text)) {
    frequency = 'single_one_time';
  } else if (/premium\s*frequency\s*[:\-]?\s*monthly|\bmonthly\s*mode\b/i.test(text)) {
    frequency = 'monthly';
  } else if (/premium\s*frequency\s*[:\-]?\s*quarterly|\bquarterly\s*mode\b/i.test(text)) {
    frequency = 'quarterly';
  } else if (/half[\s\-]?yearly|semi[\s\-]?annual/i.test(text)) {
    frequency = 'half_yearly';
  } else if (durationDays > 366) {
    frequency = /multi[\s\-]?year|recurring\s*multi/i.test(text) ? 'multi_year' : 'single_one_time';
  }

  const isAutoRenew = frequency !== 'single_one_time' || /\bauto[\s\-]?renew(?:al)?\s*(?:yes|enabled|on|active)\b/i.test(text);
  if (frequency === 'single_one_time') {
    nextDueDate = null;
  }

  // 7. Policy Number, Nominee, Lender Assignment, Waiting Period Notes
  const polNumMatch = text.match(
    /(?:policy|certificate(?:\s*of\s*insurance)?|master\s*policy)\s*(?:no\.?|number|#)\s*[:\-]?\s*([A-Z0-9\/\-]{5,32})/i
  );
  const policyNumber = polNumMatch ? polNumMatch[1].trim() : '';

  const nomMatch = text.match(
    /(?:nominee\s*(?:name)?|beneficiary\s*(?:name)?)\s*[:\-]+\s*([A-Za-z][A-Za-z .]{1,45})/i
  );
  const nomineeName = nomMatch
    ? nomMatch[1].replace(/\b(relationship|age|dob|share|percentage|date)\b.*$/i, '').trim()
    : '';

  const masterBankMatch = text.match(
    /(?:master\s*policyholder|hypothecat(?:ed|ion)\s*(?:to|with)|assigned\s*(?:to|in\s*favou?r\s*of)|financier\s*(?:name)?|lender)\s*[:\-]+\s*([^\n]{2,65})/i
  );
  const isAssignedToLender = Boolean(
    masterBankMatch ||
      /\b(?:payout\s*to\s*lender|assigned\s*to\s*(?:bank|lender|hdfc|icici|sbi|axis|canara|bajaj)|master\s*policyholder)\b/i.test(
        text
      )
  );
  let linkedLiabilityOrAsset = masterBankMatch ? masterBankMatch[1].replace(/\s+/g, ' ').trim() : '';
  if (Array.isArray(existingLoans) && existingLoans.length > 0 && (isAssignedToLender || linkedLiabilityOrAsset)) {
    const hay = `${linkedLiabilityOrAsset} ${text}`.toLowerCase();
    const matchedLoan = existingLoans.find((l) => {
      if (!l?.name || l.deletedAt) return false;
      const firstWord = String(l.name).toLowerCase().split(/\s+/)[0];
      return firstWord.length >= 3 && hay.includes(firstWord);
    });
    if (matchedLoan) {
      linkedLiabilityOrAsset = `${matchedLoan.name}${masterBankMatch ? ` (${masterBankMatch[1].trim()})` : ''}`;
    }
  }

  const waitingLines = text
    .split(/\n/)
    .map((l) => l.trim())
    .filter((l) => /\b(waiting\s*period|ped|pre[\-\s]?existing|deductible|co[\-\s]?pay|survival\s*period|exclusion)\b/i.test(l))
    .slice(0, 3);
  const waitingPeriodNotes = waitingLines.join(' · ').slice(0, 220);

  const lowConfidenceFields = [];
  if (!policyName) lowConfidenceFields.push('policyName');
  if (!billedAmount) lowConfidenceFields.push('billedAmount');
  if (!sumInsured) lowConfidenceFields.push('sumInsured');
  if (!startDate) lowConfidenceFields.push('startDate');
  if (!expiryDate) lowConfidenceFields.push('expiryDate');
  if (frequency !== 'single_one_time' && !nextDueDate) lowConfidenceFields.push('nextDueDate');
  if (!nomineeName) lowConfidenceFields.push('nomineeName');
  if (!policyNumber) lowConfidenceFields.push('policyNumber');

  return {
    policyName,
    insurerName,
    category,
    sumInsured,
    billedAmount,
    basePremium,
    frequency,
    startDate,
    expiryDate,
    nextDueDate,
    isAutoRenew,
    policyNumber,
    nomineeName,
    linkedLiabilityOrAsset,
    isAssignedToLender,
    taxDeductibleAmount,
    waitingPeriodNotes,
    lowConfidenceFields,
    rawTextMatched: true,
  };
}
