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
 * Normalize insurance/other premium amount into a monthly equivalent.
 * @param {number} amount
 * @param {'monthly'|'quarterly'|'half_yearly'|'annual'} frequency
 * @returns {number}
 */
export function toMonthlyPremium(amount, frequency) {
  const val = Number(amount) || 0;
  switch (frequency) {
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
 * Compute remaining months from startDate (YYYY-MM or YYYY-MM-DD) and total tenure.
 * Falls back to explicit remainingMonths when startDate/tenureMonths are omitted.
 * @param {string|undefined} startDate
 * @param {number|undefined} tenureMonths
 * @param {number|undefined} fallbackRemaining
 * @param {Date} [refDate]
 * @returns {number}
 */
export function computeRemainingMonths(startDate, tenureMonths, fallbackRemaining, refDate = new Date()) {
  const tenure = Number(tenureMonths);
  if (startDate && /^\d{4}-\d{2}/.test(startDate) && tenure > 0) {
    const [yStr, mStr] = startDate.split('-');
    const startYear = Number(yStr);
    const startMonth = Number(mStr);
    if (startYear > 1900 && startMonth >= 1 && startMonth <= 12) {
      const refYear = refDate.getFullYear();
      const refMonth = refDate.getMonth() + 1;
      const elapsed = Math.max(0, (refYear - startYear) * 12 + (refMonth - startMonth));
      return Math.max(0, tenure - elapsed);
    }
  }
  return Math.max(0, Number(fallbackRemaining) || 0);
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
    (e) => computeRemainingMonths(e.startDate, e.totalMonths, e.remainingMonths) > 0
  );
  const claimedEmiIds = new Set();
  const billBreakdowns = [];
  const warnings = [];
  let totalDeduplicated = 0;

  for (const bill of creditCardBills) {
    const statementAmount = Math.max(0, Number(bill.statementAmount) || 0);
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
    if (rawMatchedEmiSum > statementAmount && matchedEmis.length > 0) {
      deduplicatedAmount = statementAmount;
      warnings.push({
        billId: bill.id,
        cardName: bill.cardName,
        message: `Linked EMIs (${formatINR(rawMatchedEmiSum)}) exceed "${bill.cardName}" statement bill (${formatINR(statementAmount)}). Deduplication capped at ${formatINR(statementAmount)}.`,
      });
    }

    totalDeduplicated += deduplicatedAmount;

    billBreakdowns.push({
      billId: bill.id,
      cardName: bill.cardName,
      statementAmount,
      deduplicatedEmiAmount: deduplicatedAmount,
      nonEmiCardSpend: Math.max(0, statementAmount - deduplicatedAmount),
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

  const totalSpend = swiggyFoodTotal + swiggyInstamartTotal + zeptoTotal;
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
 * Full financial report, stability score (0-100), and tailored suggestions/tips.
 * @param {object} ledger
 * @param {object} [options]
 */
export function computeFinancialReport(ledger, options = {}) {
  const profile = ledger?.profile || {};
  const loans = ledger?.loans || [];
  const productEmis = ledger?.productEmis || [];
  const creditCardBills = ledger?.creditCardBills || [];
  const rents = ledger?.rents || [];
  const premiums = ledger?.premiums || [];
  const savingsAccounts = ledger?.savingsAccounts || [];
  const investments = ledger?.investments || [];
  const quickCommerceOrders = ledger?.quickCommerceOrders || [];

  const monthlyIncome = Math.max(0, Number(profile.monthlyIncome) || 0);

  // Determine active month for quick commerce (either passed, or latest month in data, or current YYYY-MM)
  let activeMonth = options.month;
  if (!activeMonth) {
    const months = quickCommerceOrders
      .map((o) => String(o.date || '').slice(0, 7))
      .filter((m) => /^\d{4}-\d{2}$/.test(m))
      .sort();
    activeMonth = months.length > 0 ? months[months.length - 1] : new Date().toISOString().slice(0, 7);
  }

  // 1. Liabilities
  const activeLoans = loans.filter(
    (l) => computeRemainingMonths(l.startDate, l.tenureMonths, l.remainingMonths) > 0
  );
  const loansMonthly = activeLoans.reduce((s, l) => s + Math.max(0, Number(l.monthlyEmi) || 0), 0);
  const totalLoanPrincipal = activeLoans.reduce(
    (s, l) => s + Math.max(0, Number(l.principalRemaining) || 0),
    0
  );

  const activeProductEmis = productEmis.filter(
    (e) => computeRemainingMonths(e.startDate, e.totalMonths, e.remainingMonths) > 0
  );
  const productEmisMonthly = activeProductEmis.reduce(
    (s, e) => s + Math.max(0, Number(e.monthlyEmi) || 0),
    0
  );

  const ccBillsTotal = creditCardBills.reduce(
    (s, b) => s + Math.max(0, Number(b.statementAmount) || 0),
    0
  );
  const ccBillsUnpaid = creditCardBills
    .filter((b) => !b.isPaid)
    .reduce((s, b) => s + Math.max(0, Number(b.statementAmount) || 0), 0);

  const rentMonthly = rents.reduce((s, r) => s + Math.max(0, Number(r.monthlyAmount) || 0), 0);
  const premiumsMonthly = premiums.reduce(
    (s, p) => s + toMonthlyPremium(p.amount, p.frequency),
    0
  );

  const deduplication = computeDeduplication(productEmis, creditCardBills);

  const grossMonthlyLiabilities =
    loansMonthly + productEmisMonthly + ccBillsTotal + rentMonthly + premiumsMonthly;
  const netMonthlyLiabilities = Math.max(
    0,
    grossMonthlyLiabilities - deduplication.totalDeduplicated
  );

  // 2. Savings & Investments
  const totalSavingsAccounts = savingsAccounts.reduce(
    (s, a) => s + Math.max(0, Number(a.balance) || 0),
    0
  );
  const monthlySavingsContribution = savingsAccounts.reduce(
    (s, a) => s + Math.max(0, Number(a.monthlyContribution) || 0),
    0
  );
  const totalLiquidSavings =
    savingsAccounts.length > 0
      ? totalSavingsAccounts
      : Math.max(0, Number(profile.liquidSavings) || 0);

  const totalInvested = investments.reduce(
    (s, inv) => s + Math.max(0, Number(inv.investedAmount) || 0),
    0
  );
  const totalPortfolioValue = investments.reduce(
    (s, inv) => s + Math.max(0, Number(inv.currentValue) || 0),
    0
  );
  const totalMonthlySip = investments.reduce(
    (s, inv) => s + Math.max(0, Number(inv.monthlySip) || 0),
    0
  );
  const portfolioGain = totalPortfolioValue - totalInvested;
  const portfolioGainPct = totalInvested > 0 ? (portfolioGain / totalInvested) * 100 : 0;

  const assetAllocation = {};
  for (const inv of investments) {
    const cat = inv.category || 'Other';
    assetAllocation[cat] = (assetAllocation[cat] || 0) + Math.max(0, Number(inv.currentValue) || 0);
  }

  // 3. Swiggy & Zepto
  const quickCommerce = computeQuickCommerceSummary(quickCommerceOrders, activeMonth);

  // 4. Cashflow & Ratios
  const totalCommittedOutflow = netMonthlyLiabilities + totalMonthlySip + quickCommerce.totalSpend;
  const unallocatedMonthlySurplus = monthlyIncome - totalCommittedOutflow;
  const dtiRatio = monthlyIncome > 0 ? (netMonthlyLiabilities / monthlyIncome) * 100 : 0;
  const investmentRate = monthlyIncome > 0 ? (totalMonthlySip / monthlyIncome) * 100 : 0;
  const effectiveMonthlySavings =
    totalMonthlySip + Math.max(0, monthlySavingsContribution) + Math.max(0, unallocatedMonthlySurplus);
  const savingsAndInvestmentRate =
    monthlyIncome > 0
      ? ((totalMonthlySip + Math.max(0, monthlySavingsContribution)) / monthlyIncome) * 100
      : 0;
  const quickCommerceIncomePct =
    monthlyIncome > 0 ? (quickCommerce.totalSpend / monthlyIncome) * 100 : 0;

  // Essential monthly baseline for emergency runway (net liabilities + basic living cushion)
  const essentialMonthlyBurn = Math.max(1, netMonthlyLiabilities);
  const emergencyRunwayMonths =
    netMonthlyLiabilities > 0 ? totalLiquidSavings / essentialMonthlyBurn : totalLiquidSavings > 0 ? 12 : 0;

  // Net worth snapshot
  const totalAssets = totalLiquidSavings + totalPortfolioValue;
  const totalDebtBalance =
    totalLoanPrincipal +
    ccBillsUnpaid +
    activeProductEmis.reduce(
      (s, e) =>
        s +
        (Number(e.monthlyEmi) || 0) *
          computeRemainingMonths(e.startDate, e.totalMonths, e.remainingMonths),
      0
    );
  const netWorth = totalAssets - totalDebtBalance;

  // 5. Financial Stability Score (0-100 across 5 weighted pillars)
  // Pillar A: Debt & Liability Load (max 25 pts) — ideal DTI <= 30%
  let dtiScore = 0;
  if (monthlyIncome > 0) {
    if (dtiRatio <= 25) dtiScore = 25;
    else if (dtiRatio <= 35) dtiScore = 21;
    else if (dtiRatio <= 45) dtiScore = 15;
    else if (dtiRatio <= 55) dtiScore = 9;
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

  // Pillar D: Quick-Commerce & Discretionary Control (max 15 pts) — ideal <= 4% of income
  let lifestyleScore = 15;
  if (monthlyIncome > 0) {
    if (quickCommerceIncomePct <= 3) lifestyleScore = 15;
    else if (quickCommerceIncomePct <= 5) lifestyleScore = 12;
    else if (quickCommerceIncomePct <= 8) lifestyleScore = 8;
    else if (quickCommerceIncomePct <= 12) lifestyleScore = 4;
    else lifestyleScore = 1;
  }

  // Pillar E: Risk Protection & Debt Quality (max 15 pts)
  const hasHealthInsurance = premiums.some((p) => p.category === 'Health');
  const hasTermLife = premiums.some((p) => p.category === 'Term Life');
  const highInterestLoans = loans.filter((l) => (Number(l.interestRate) || 0) >= 12);
  let protectionScore = 5;
  if (hasHealthInsurance) protectionScore += 5;
  if (hasTermLife) protectionScore += 3;
  if (highInterestLoans.length === 0) protectionScore += 2;
  protectionScore = Math.min(15, protectionScore);

  const stabilityScore = Math.round(
    dtiScore + investScore + emergencyScore + lifestyleScore + protectionScore
  );

  let stabilityBand = 'Needs Attention';
  if (stabilityScore >= 80) stabilityBand = 'Strong & Resilient';
  else if (stabilityScore >= 65) stabilityBand = 'Healthy (Room to Optimize)';
  else if (stabilityScore >= 45) stabilityBand = 'Moderate / Vulnerable';

  // 6. Personalized Suggestions & Tips Based on User's Report
  const userName = String(profile.userName || '').trim() || 'Loki';
  const suggestions = generateSuggestions({
    userName,
    monthlyIncome,
    dtiRatio,
    netMonthlyLiabilities,
    deduplication,
    loans,
    activeProductEmis,
    creditCardBills,
    ccBillsUnpaid,
    rentMonthly,
    premiums,
    hasHealthInsurance,
    hasTermLife,
    totalLiquidSavings,
    emergencyRunwayMonths,
    targetEmergencyMonths: Number(profile.targetEmergencyMonths) || 6,
    totalMonthlySip,
    savingsAndInvestmentRate,
    investments,
    assetAllocation,
    totalPortfolioValue,
    quickCommerce,
    quickCommerceIncomePct,
    unallocatedMonthlySurplus,
    activeMonth,
  });

  return {
    activeMonth,
    profile: {
      userName,
      monthlyIncome,
      totalLiquidSavings,
      monthlySavingsGoal: Number(profile.monthlySavingsGoal) || 0,
      targetEmergencyMonths: Number(profile.targetEmergencyMonths) || 6,
    },
    liabilities: {
      loansMonthly,
      totalLoanPrincipal,
      productEmisMonthly,
      activeProductEmisCount: activeProductEmis.length,
      ccBillsTotal,
      ccBillsUnpaid,
      rentMonthly,
      premiumsMonthly,
      grossMonthlyLiabilities,
      deduplicatedOverlapTotal: deduplication.totalDeduplicated,
      netMonthlyLiabilities,
      deduplication,
    },
    savingsAndInvestments: {
      totalLiquidSavings,
      monthlySavingsContribution,
      totalInvested,
      totalPortfolioValue,
      portfolioGain,
      portfolioGainPct,
      totalMonthlySip,
      assetAllocation,
    },
    quickCommerce,
    cashflow: {
      monthlyIncome,
      netMonthlyLiabilities,
      totalMonthlySip,
      quickCommerceSpend: quickCommerce.totalSpend,
      totalCommittedOutflow,
      unallocatedMonthlySurplus,
      effectiveMonthlySavings,
      dtiRatio,
      investmentRate,
      savingsAndInvestmentRate,
      quickCommerceIncomePct,
      emergencyRunwayMonths,
      totalAssets,
      totalDebtBalance,
      netWorth,
    },
    stability: {
      score: stabilityScore,
      band: stabilityBand,
      pillars: [
        { key: 'dti', label: 'Liability Load (DTI)', score: dtiScore, max: 25, metric: `${dtiRatio.toFixed(1)}% of income` },
        { key: 'invest', label: 'Savings & SIP Rate', score: investScore, max: 25, metric: `${savingsAndInvestmentRate.toFixed(1)}% of income` },
        { key: 'emergency', label: 'Emergency Runway', score: emergencyScore, max: 20, metric: `${emergencyRunwayMonths.toFixed(1)} months` },
        { key: 'lifestyle', label: 'Swiggy & Zepto Control', score: lifestyleScore, max: 15, metric: `${quickCommerceIncomePct.toFixed(1)}% of income` },
        { key: 'protection', label: 'Insurance & Debt Quality', score: protectionScore, max: 15, metric: `${hasHealthInsurance ? 'Health ✓' : 'No Health'} · ${hasTermLife ? 'Term ✓' : 'No Term'}` },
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
    .filter((l) => (Number(l.interestRate) || 0) >= 11.5 && (Number(l.principalRemaining) || 0) > 0)
    .sort((a, b) => (Number(b.interestRate) || 0) - (Number(a.interestRate) || 0));

  if (expensiveLoans.length > 0) {
    const top = expensiveLoans[0];
    const extraPrepay = Math.min(Math.round(ctx.monthlyIncome * 0.05) || 5000, Number(top.principalRemaining));
    tips.push({
      id: `high-interest-${top.id}`,
      priority: 'high',
      category: 'Debt Optimization',
      title: `Prioritize prepaying "${top.name}" (${top.interestRate}% p.a.)`,
      detail: `At ${top.interestRate}% interest on ${formatINR(top.principalRemaining)} principal, this loan costs significantly more than typical FD/debt returns (~7%). Adding ${formatINR(extraPrepay)}/mo extra prepayment directly reduces principal and shortens tenure.`,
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
  const targetFund = ctx.netMonthlyLiabilities * targetMonths;
  if (ctx.netMonthlyLiabilities > 0 && ctx.emergencyRunwayMonths < targetMonths) {
    const shortfall = Math.max(0, targetFund - ctx.totalLiquidSavings);
    const monthlyTopUp = Math.round(shortfall / 12);
    tips.push({
      id: 'emergency-runway',
      priority: ctx.emergencyRunwayMonths < 3 ? 'high' : 'medium',
      category: 'Emergency Buffer',
      title: `Emergency fund covers ${ctx.emergencyRunwayMonths.toFixed(1)} months (target ${targetMonths} mo)`,
      detail: `You have ${formatINR(ctx.totalLiquidSavings)} in liquid savings against ${formatINR(ctx.netMonthlyLiabilities)}/mo net liabilities. Building an extra ${formatINR(shortfall)} (about ${formatINR(monthlyTopUp)}/mo over 12 months) into a liquid fund or sweep-in FD secures your ${targetMonths}-month buffer.`,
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
        title: `${ctx.userName}, trim Swiggy & Zepto spend (${formatINR(ctx.quickCommerce.totalSpend)} in ${ctx.activeMonth})`,
        detail: `You placed ${ctx.quickCommerce.orderCount} orders averaging ${formatINR(ctx.quickCommerce.averageOrderValue)} (${qcPct.toFixed(1)}% of income; ${ctx.quickCommerce.impulseCount} snacks/late-night orders totaling ${formatINR(ctx.quickCommerce.impulseTotal)}). Cutting non-grocery delivery orders by 35% saves ${formatINR(cutTarget)}/mo — invested in a 12% SIP, that compounds to ~${formatINR(fv10Yr)} in 10 years.`,
        impactMonthly: cutTarget,
        actionLabel: 'Analyze Orders',
        targetTab: 'quickcommerce',
      });
    } else {
      tips.push({
        id: 'quick-commerce-healthy',
        priority: 'info',
        category: 'Food & Quick-Commerce Habits',
        title: `Nice discipline, ${ctx.userName} — Swiggy & Zepto is contained (${qcPct.toFixed(1)}% of income)`,
        detail: `${ctx.quickCommerce.orderCount} orders totaling ${formatINR(ctx.quickCommerce.totalSpend)} in ${ctx.activeMonth}. Batching Zepto grocery carts once a week can still save ~${formatINR(ctx.quickCommerce.feesTotal)}/mo in delivery & handling fees.`,
        impactMonthly: Math.round(ctx.quickCommerce.feesTotal),
        actionLabel: 'View Breakdown',
        targetTab: 'quickcommerce',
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

  if (ctx.totalPortfolioValue > 0) {
    const equityVal =
      (ctx.assetAllocation['Mutual Funds / SIP'] || 0) +
      (ctx.assetAllocation['Stocks / Equity'] || 0);
    const equityShare = (equityVal / ctx.totalPortfolioValue) * 100;
    if (equityShare < 35) {
      tips.push({
        id: 'allocation-equity-low',
        priority: 'medium',
        category: 'Asset Allocation',
        title: `Equity allocation is low (${equityShare.toFixed(0)}% of portfolio)`,
        detail: `Most of your ${formatINR(ctx.totalPortfolioValue)} portfolio sits in fixed-income/cash instruments. For goals >5 years away, gradually tilting new SIPs toward diversified index/flexi-cap mutual funds helps beat inflation.`,
        impactMonthly: 0,
        actionLabel: 'Check Allocation',
        targetTab: 'investments',
      });
    }
  }

  // 7. Insurance & Credit Card checks
  if (!ctx.hasHealthInsurance) {
    tips.push({
      id: 'missing-health-insurance',
      priority: 'high',
      category: 'Risk Protection',
      title: 'No Health Insurance premium detected',
      detail: 'A single hospitalization can wipe out your emergency savings and force high-interest debt. Add a dedicated health cover (₹10L+ base or super top-up) and log its annual/monthly premium here.',
      impactMonthly: 0,
      actionLabel: 'Add Premium',
      targetTab: 'liabilities',
    });
  }

  if (!ctx.hasTermLife && (ctx.loans.length > 0 || ctx.activeProductEmis.length > 0)) {
    tips.push({
      id: 'missing-term-life',
      priority: 'medium',
      category: 'Risk Protection',
      title: 'Consider Term Life cover alongside active loans',
      detail: 'With active debt obligations, a pure Term Life policy (10–15x annual income) ensures liabilities never burden dependents.',
      impactMonthly: 0,
      actionLabel: 'Add Premium',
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

  // 8. Unallocated surplus tip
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
    if (lower.includes('zepto')) platform = 'Zepto';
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
