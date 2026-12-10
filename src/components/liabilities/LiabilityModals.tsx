import React, { useEffect, useMemo, useState } from 'react';
import {
  computeLoanPrincipalRemaining,
  computeRemainingMonths,
  formatINR,
} from '../../../shared/financeEngine';
import type {
  CollectionName,
  CreditCardBillItem,
  Ledger,
  LoanItem,
  PremiumItem,
  ProductEmiItem,
  RentItem,
  SavedCreditCardItem,
} from '../../types/finance';

export type LiabilityModalState =
  | null
  | { kind: 'creditCard'; editItem?: CreditCardBillItem }
  | { kind: 'savedCard'; editItem?: SavedCreditCardItem }
  | { kind: 'productEmi'; editItem?: ProductEmiItem }
  | { kind: 'loan'; editItem?: LoanItem }
  | { kind: 'rent'; editItem?: RentItem }
  | { kind: 'premium'; editItem?: PremiumItem };

interface Props {
  modal: LiabilityModalState;
  ledger: Ledger;
  onClose: () => void;
  onAdd: <T extends object>(collection: CollectionName, item: T) => Promise<void>;
  onUpdate: <T extends object>(
    collection: CollectionName,
    id: string,
    patch: Partial<T>
  ) => Promise<void>;
}

export const LiabilityModals: React.FC<Props> = ({
  modal,
  ledger,
  onClose,
  onAdd,
  onUpdate,
}) => {
  const currentMonthStr = new Date().toISOString().slice(0, 7);
  const activeBills = useMemo(
    () => ledger.creditCardBills.filter((b) => !b.deletedAt),
    [ledger.creditCardBills]
  );
  const savedCards = useMemo(
    () => (ledger.savedCreditCards || []).filter((c) => !c.deletedAt),
    [ledger.savedCreditCards]
  );

  const [ccForm, setCcForm] = useState({
    savedCardId: '',
    cardName: '',
    cardLast4: '',
    statementAmount: '',
    friendCoveredAmount: '',
    friendName: '',
    minimumDue: '',
    creditLimit: '',
    billingMonth: currentMonthStr,
    dueDate: new Date().toISOString().slice(0, 10),
    autoDeduplicateLinkedEmis: true,
    apr: '40',
  });

  const [savedCardForm, setSavedCardForm] = useState({
    cardName: '',
    bankName: '',
    last4: '',
    creditLimit: '',
    othersUsageAmount: '',
    othersUsageName: '',
    isActive: true,
    notes: '',
  });

  const [emiForm, setEmiForm] = useState({
    productName: '',
    merchantOrLender: '',
    monthlyEmi: '',
    startDate: currentMonthStr,
    totalMonths: '',
    interestRate: '0',
    paymentSource: 'credit_card' as 'credit_card' | 'bank_nbfc',
    creditCardName: '',
    creditCardBillId: '',
    includedInCardBill: true,
    dueDay: '15',
  });

  const [loanForm, setLoanForm] = useState({
    name: '',
    loanType: 'Personal' as LoanItem['loanType'],
    totalLoanAmount: '',
    manualPrincipal: '',
    useManualPrincipal: false,
    interestRate: '11.5',
    monthlyEmi: '',
    startDate: currentMonthStr,
    tenureMonths: '',
    maturityDate: '',
    dueDay: '5',
  });

  const [rentForm, setRentForm] = useState({
    label: '',
    monthlyAmount: '',
    dueDay: '3',
    securityDeposit: '',
  });

  const [premForm, setPremForm] = useState({
    policyName: '',
    category: 'Health' as PremiumItem['category'],
    amount: '',
    frequency: 'annual' as PremiumItem['frequency'],
    nextDueDate: new Date().toISOString().slice(0, 10),
    startDate: '',
    payoutDate: '',
    expectedPayoutAmount: '',
  });

  useEffect(() => {
    if (!modal) return;
    if (modal.kind === 'creditCard') {
      const it = modal.editItem;
      const defaultCard = !it && savedCards.length > 0 ? savedCards[0] : undefined;
      setCcForm({
        savedCardId: it?.savedCardId || defaultCard?.id || '',
        cardName: it?.cardName || defaultCard?.cardName || '',
        cardLast4: it?.cardLast4 || defaultCard?.last4 || '',
        statementAmount: it ? String(it.statementAmount) : '',
        friendCoveredAmount: it?.friendCoveredAmount
          ? String(it.friendCoveredAmount)
          : defaultCard?.othersUsageAmount
          ? String(defaultCard.othersUsageAmount)
          : '',
        friendName: it?.friendName || defaultCard?.othersUsageName || '',
        minimumDue: it ? String(it.minimumDue) : '',
        creditLimit: it?.creditLimit
          ? String(it.creditLimit)
          : defaultCard?.creditLimit
          ? String(defaultCard.creditLimit)
          : '',
        billingMonth: it?.billingMonth || currentMonthStr,
        dueDate: it?.dueDate || new Date().toISOString().slice(0, 10),
        autoDeduplicateLinkedEmis: it ? it.autoDeduplicateLinkedEmis !== false : true,
        apr: it ? String(it.apr) : '40',
      });
    } else if (modal.kind === 'savedCard') {
      const it = modal.editItem;
      setSavedCardForm({
        cardName: it?.cardName || '',
        bankName: it?.bankName || '',
        last4: it?.last4 || '',
        creditLimit: it?.creditLimit ? String(it.creditLimit) : '',
        othersUsageAmount: it?.othersUsageAmount ? String(it.othersUsageAmount) : '',
        othersUsageName: it?.othersUsageName || '',
        isActive: it ? it.isActive !== false : true,
        notes: it?.notes || '',
      });
    } else if (modal.kind === 'productEmi') {
      const it = modal.editItem;
      setEmiForm({
        productName: it?.productName || '',
        merchantOrLender: it?.merchantOrLender || '',
        monthlyEmi: it ? String(it.monthlyEmi) : '',
        startDate: it?.startDate || currentMonthStr,
        totalMonths: it ? String(it.totalMonths) : '',
        interestRate: it ? String(it.interestRate) : '0',
        paymentSource: it?.paymentSource || 'credit_card',
        creditCardName: it?.creditCardName || activeBills[0]?.cardName || '',
        creditCardBillId: it?.creditCardBillId || activeBills[0]?.id || '',
        includedInCardBill: it ? it.includedInCardBill : true,
        dueDay: it ? String(it.dueDay) : '15',
      });
    } else if (modal.kind === 'loan') {
      const it = modal.editItem;
      setLoanForm({
        name: it?.name || '',
        loanType: it?.loanType || 'Personal',
        totalLoanAmount: it ? String(it.totalLoanAmount ?? it.principalRemaining ?? '') : '',
        manualPrincipal: it ? String(it.principalRemaining ?? '') : '',
        useManualPrincipal: Boolean(it?.useManualPrincipal),
        interestRate: it ? String(it.interestRate) : '',
        monthlyEmi: it ? String(it.monthlyEmi) : '',
        startDate: it?.startDate || currentMonthStr,
        tenureMonths: it ? String(it.tenureMonths || it.remainingMonths || '') : '',
        maturityDate: it?.maturityDate || '',
        dueDay: it ? String(it.dueDay) : '5',
      });
    } else if (modal.kind === 'rent') {
      const it = modal.editItem;
      setRentForm({
        label: it?.label || '',
        monthlyAmount: it ? String(it.monthlyAmount) : '',
        dueDay: it ? String(it.dueDay) : '3',
        securityDeposit: it ? String(it.securityDeposit) : '',
      });
    } else if (modal.kind === 'premium') {
      const it = modal.editItem;
      setPremForm({
        policyName: it?.policyName || '',
        category: it?.category || 'Health',
        amount: it ? String(it.amount) : '',
        frequency: it?.frequency || 'annual',
        nextDueDate: it?.nextDueDate || new Date().toISOString().slice(0, 10),
        startDate: it?.startDate || '',
        payoutDate: it?.payoutDate || '',
        expectedPayoutAmount: it?.expectedPayoutAmount ? String(it.expectedPayoutAmount) : '',
      });
    }
  }, [modal, activeBills, savedCards, currentMonthStr]);

  const computedLoanRemaining = useMemo(
    () =>
      computeRemainingMonths(
        loanForm.startDate,
        Number(loanForm.tenureMonths) || 0,
        Number(loanForm.tenureMonths) || 0,
        new Date(),
        Number(loanForm.dueDay) || undefined,
        loanForm.maturityDate || undefined
      ),
    [loanForm.startDate, loanForm.tenureMonths, loanForm.dueDay, loanForm.maturityDate]
  );

  const computedLoanPrincipal = useMemo(
    () =>
      loanForm.useManualPrincipal
        ? Math.max(0, Number(loanForm.manualPrincipal) || 0)
        : computeLoanPrincipalRemaining({
            totalLoanAmount: Number(loanForm.totalLoanAmount) || 0,
            principalRemaining: Number(loanForm.totalLoanAmount) || 0,
            interestRate: Number(loanForm.interestRate) || 0,
            monthlyEmi: Number(loanForm.monthlyEmi) || 0,
            startDate: loanForm.startDate,
            tenureMonths: Number(loanForm.tenureMonths) || 0,
            maturityDate: loanForm.maturityDate || undefined,
            remainingMonths: computedLoanRemaining,
            dueDay: Number(loanForm.dueDay) || undefined,
          }),
    [loanForm, computedLoanRemaining]
  );

  const computedEmiRemaining = useMemo(
    () =>
      computeRemainingMonths(
        emiForm.startDate,
        Number(emiForm.totalMonths) || 0,
        Number(emiForm.totalMonths) || 0,
        new Date(),
        Number(emiForm.dueDay) || undefined
      ),
    [emiForm.startDate, emiForm.totalMonths, emiForm.dueDay]
  );

  if (!modal) return null;

  const submitCc = async (e: React.FormEvent) => {
    e.preventDefault();
    const stmtAmt = Number(ccForm.statementAmount) || 0;
    const friendAmt = Math.min(stmtAmt, Math.max(0, Number(ccForm.friendCoveredAmount) || 0));
    const payload: Omit<CreditCardBillItem, 'id'> = {
      cardName: ccForm.cardName.trim(),
      savedCardId: ccForm.savedCardId || undefined,
      cardLast4: ccForm.cardLast4.trim() || undefined,
      statementAmount: stmtAmt,
      friendCoveredAmount: friendAmt > 0 ? friendAmt : undefined,
      friendName: friendAmt > 0 ? ccForm.friendName.trim() || 'Friend' : undefined,
      minimumDue: Number(ccForm.minimumDue) || 0,
      creditLimit: Number(ccForm.creditLimit) || undefined,
      billingMonth: ccForm.billingMonth,
      dueDate: ccForm.dueDate,
      isPaid: modal.kind === 'creditCard' && modal.editItem ? modal.editItem.isPaid : false,
      autoDeduplicateLinkedEmis: ccForm.autoDeduplicateLinkedEmis,
      apr: Number(ccForm.apr) || 40,
      sourceMessageId: modal.kind === 'creditCard' ? modal.editItem?.sourceMessageId : undefined,
    };
    if (modal.kind === 'creditCard' && modal.editItem) {
      await onUpdate('creditCardBills', modal.editItem.id, payload);
    } else {
      await onAdd('creditCardBills', payload);
    }
    onClose();
  };

  const submitSavedCard = async (e: React.FormEvent) => {
    e.preventDefault();
    const othersAmt = Math.max(0, Number(savedCardForm.othersUsageAmount) || 0);
    const payload: Omit<SavedCreditCardItem, 'id'> = {
      cardName: savedCardForm.cardName.trim(),
      bankName: savedCardForm.bankName.trim() || undefined,
      last4: savedCardForm.last4.replace(/\D/g, '').slice(-4),
      creditLimit: Number(savedCardForm.creditLimit) || undefined,
      othersUsageAmount: othersAmt > 0 ? othersAmt : undefined,
      othersUsageName: othersAmt > 0 ? savedCardForm.othersUsageName.trim() || 'Friend' : undefined,
      isActive: savedCardForm.isActive,
      notes: savedCardForm.notes.trim() || undefined,
    };
    if (modal.kind === 'savedCard' && modal.editItem) {
      await onUpdate('savedCreditCards', modal.editItem.id, payload);
    } else {
      await onAdd('savedCreditCards', payload);
    }
    onClose();
  };

  const submitEmi = async (e: React.FormEvent) => {
    e.preventDefault();
    const selectedBill = activeBills.find((b) => b.id === emiForm.creditCardBillId);
    const totalMo = Number(emiForm.totalMonths) || 12;
    const dueD = Number(emiForm.dueDay) || 15;
    const remMo = computeRemainingMonths(emiForm.startDate, totalMo, totalMo, new Date(), dueD);
    const payload: Omit<ProductEmiItem, 'id'> = {
      productName: emiForm.productName.trim(),
      merchantOrLender: emiForm.merchantOrLender.trim() || 'Merchant / Card EMI',
      monthlyEmi: Number(emiForm.monthlyEmi) || 0,
      startDate: emiForm.startDate,
      totalMonths: totalMo,
      remainingMonths: remMo,
      interestRate: Number(emiForm.interestRate) || 0,
      paymentSource: emiForm.paymentSource,
      creditCardName:
        emiForm.paymentSource === 'credit_card'
          ? selectedBill?.cardName || emiForm.creditCardName.trim()
          : '',
      creditCardBillId:
        emiForm.paymentSource === 'credit_card' && emiForm.creditCardBillId
          ? emiForm.creditCardBillId
          : null,
      includedInCardBill:
        emiForm.paymentSource === 'credit_card' ? emiForm.includedInCardBill : false,
      dueDay: dueD,
    };
    if (modal.kind === 'productEmi' && modal.editItem) {
      await onUpdate('productEmis', modal.editItem.id, payload);
    } else {
      await onAdd('productEmis', payload);
    }
    onClose();
  };

  const submitLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    const tenureMo = Number(loanForm.tenureMonths) || 12;
    const totalAmt = Number(loanForm.totalLoanAmount) || 0;
    const dueD = Number(loanForm.dueDay) || 5;
    const matDate = loanForm.maturityDate.trim() || undefined;
    const remMo = computeRemainingMonths(
      loanForm.startDate,
      tenureMo,
      tenureMo,
      new Date(),
      dueD,
      matDate
    );
    const estPrincipal = loanForm.useManualPrincipal
      ? Math.max(0, Number(loanForm.manualPrincipal) || 0)
      : computeLoanPrincipalRemaining({
          totalLoanAmount: totalAmt,
          principalRemaining: totalAmt,
          interestRate: Number(loanForm.interestRate) || 0,
          monthlyEmi: Number(loanForm.monthlyEmi) || 0,
          startDate: loanForm.startDate,
          tenureMonths: tenureMo,
          maturityDate: matDate,
          remainingMonths: remMo,
          dueDay: dueD,
        });
    const payload: Omit<LoanItem, 'id'> = {
      name: loanForm.name.trim(),
      loanType: loanForm.loanType,
      totalLoanAmount: totalAmt,
      principalRemaining: estPrincipal,
      useManualPrincipal: loanForm.useManualPrincipal,
      interestRate: Number(loanForm.interestRate) || 0,
      monthlyEmi: Number(loanForm.monthlyEmi) || 0,
      startDate: loanForm.startDate,
      tenureMonths: tenureMo,
      maturityDate: matDate,
      remainingMonths: remMo,
      dueDay: dueD,
    };
    if (modal.kind === 'loan' && modal.editItem) {
      await onUpdate('loans', modal.editItem.id, payload);
    } else {
      await onAdd('loans', payload);
    }
    onClose();
  };

  const submitRent = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload: Omit<RentItem, 'id'> = {
      label: rentForm.label.trim(),
      monthlyAmount: Number(rentForm.monthlyAmount) || 0,
      dueDay: Number(rentForm.dueDay) || 3,
      securityDeposit: Number(rentForm.securityDeposit) || 0,
    };
    if (modal.kind === 'rent' && modal.editItem) {
      await onUpdate('rents', modal.editItem.id, payload);
    } else {
      await onAdd('rents', payload);
    }
    onClose();
  };

  const submitPrem = async (e: React.FormEvent) => {
    e.preventDefault();
    const isEndowment = premForm.category === 'Endowment/ULIP';
    const payload: Omit<PremiumItem, 'id'> = {
      policyName: premForm.policyName.trim(),
      category: premForm.category,
      amount: Number(premForm.amount) || 0,
      frequency: premForm.frequency,
      nextDueDate: premForm.nextDueDate,
      startDate: isEndowment && premForm.startDate ? premForm.startDate : undefined,
      payoutDate: isEndowment && premForm.payoutDate ? premForm.payoutDate : undefined,
      expectedPayoutAmount:
        isEndowment && premForm.expectedPayoutAmount
          ? Number(premForm.expectedPayoutAmount) || 0
          : undefined,
    };
    if (modal.kind === 'premium' && modal.editItem) {
      await onUpdate('premiums', modal.editItem.id, payload);
    } else {
      await onAdd('premiums', payload);
    }
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        {modal.kind === 'savedCard' && (
          <form onSubmit={submitSavedCard} className="modal-form">
            <h3>{modal.editItem ? 'Edit Saved Credit Card' : 'Add Credit Card to Directory'}</h3>
            <div className="form-row-2">
              <label>
                Card Name
                <input
                  required
                  placeholder="e.g., Amazon Pay ICICI"
                  value={savedCardForm.cardName}
                  onChange={(e) => setSavedCardForm({ ...savedCardForm, cardName: e.target.value })}
                />
              </label>
              <label>
                Last 4 Digits
                <input
                  required
                  maxLength={4}
                  inputMode="numeric"
                  placeholder="1234"
                  value={savedCardForm.last4}
                  onChange={(e) => setSavedCardForm({ ...savedCardForm, last4: e.target.value })}
                />
              </label>
            </div>
            <div className="form-row-2">
              <label>
                Bank Name (Optional)
                <input
                  placeholder="e.g., ICICI / HDFC / Axis"
                  value={savedCardForm.bankName}
                  onChange={(e) => setSavedCardForm({ ...savedCardForm, bankName: e.target.value })}
                />
              </label>
              <label>
                Credit Limit (₹)
                <input
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  min="0"
                  placeholder="150000"
                  value={savedCardForm.creditLimit}
                  onChange={(e) => setSavedCardForm({ ...savedCardForm, creditLimit: e.target.value })}
                />
              </label>
            </div>
            <div className="form-row-2">
              <label>
                Others Using Currently (₹)
                <input
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  min="0"
                  placeholder="e.g., Friend Desktop EMI 14500"
                  value={savedCardForm.othersUsageAmount}
                  onChange={(e) =>
                    setSavedCardForm({ ...savedCardForm, othersUsageAmount: e.target.value })
                  }
                />
              </label>
              <label>
                Friend / Other Person Name
                <input
                  placeholder="e.g., Karthik"
                  value={savedCardForm.othersUsageName}
                  onChange={(e) =>
                    setSavedCardForm({ ...savedCardForm, othersUsageName: e.target.value })
                  }
                />
              </label>
            </div>
            <label>
              Notes (Optional)
              <input
                placeholder="e.g., Dormant card / Friend Desktop EMI card"
                value={savedCardForm.notes}
                onChange={(e) => setSavedCardForm({ ...savedCardForm, notes: e.target.value })}
              />
            </label>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={savedCardForm.isActive}
                onChange={(e) => setSavedCardForm({ ...savedCardForm, isActive: e.target.checked })}
              />
              <span>Card actively used for my own spends</span>
            </label>
            <div className="modal-actions">
              <button type="button" className="btn-ghost" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn-primary">
                {modal.editItem ? 'Update Card' : 'Save Card'}
              </button>
            </div>
          </form>
        )}

        {modal.kind === 'creditCard' && (
          <form onSubmit={submitCc} className="modal-form">
            <h3>{modal.editItem ? 'Edit Credit Card Statement' : 'Add Credit Card Statement'}</h3>
            {savedCards.length > 0 && (
              <label>
                Select Saved Card
                <select
                  value={ccForm.savedCardId}
                  onChange={(e) => {
                    const picked = savedCards.find((c) => c.id === e.target.value);
                    setCcForm({
                      ...ccForm,
                      savedCardId: e.target.value,
                      cardName: picked ? picked.cardName : ccForm.cardName,
                      cardLast4: picked ? picked.last4 : ccForm.cardLast4,
                      creditLimit: picked?.creditLimit ? String(picked.creditLimit) : ccForm.creditLimit,
                      friendCoveredAmount:
                        picked?.othersUsageAmount !== undefined
                          ? String(picked.othersUsageAmount)
                          : ccForm.friendCoveredAmount,
                      friendName: picked?.othersUsageName || ccForm.friendName,
                    });
                  }}
                >
                  <option value="">-- Enter card manually --</option>
                  {savedCards.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.cardName} (••{c.last4}) {c.isActive === false ? '· Unused' : ''}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="form-row-2">
              <label>
                Card Name
                <input
                  required
                  placeholder="e.g., HDFC Millennia"
                  value={ccForm.cardName}
                  onChange={(e) => setCcForm({ ...ccForm, cardName: e.target.value })}
                />
              </label>
              <label>
                Last 4 Digits (Opt.)
                <input
                  maxLength={4}
                  inputMode="numeric"
                  placeholder="9012"
                  value={ccForm.cardLast4}
                  onChange={(e) => setCcForm({ ...ccForm, cardLast4: e.target.value })}
                />
              </label>
            </div>
            <div className="form-row-3">
              <label>
                Statement Total (₹)
                <input
                  required
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  min="0"
                  value={ccForm.statementAmount}
                  onChange={(e) => setCcForm({ ...ccForm, statementAmount: e.target.value })}
                />
              </label>
              <label>
                Minimum Due (₹)
                <input
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  min="0"
                  value={ccForm.minimumDue}
                  onChange={(e) => setCcForm({ ...ccForm, minimumDue: e.target.value })}
                />
              </label>
              <label>
                Credit Limit (₹)
                <input
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  min="0"
                  placeholder="Optional"
                  value={ccForm.creditLimit}
                  onChange={(e) => setCcForm({ ...ccForm, creditLimit: e.target.value })}
                />
              </label>
            </div>
            <div className="form-row-2">
              <label>
                Friend Has To Pay (₹)
                <input
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  min="0"
                  placeholder="e.g., Desktop EMI share"
                  value={ccForm.friendCoveredAmount}
                  onChange={(e) => setCcForm({ ...ccForm, friendCoveredAmount: e.target.value })}
                />
              </label>
              <label>
                Friend Name (Optional)
                <input
                  placeholder="e.g., Karthik"
                  value={ccForm.friendName}
                  onChange={(e) => setCcForm({ ...ccForm, friendName: e.target.value })}
                />
              </label>
            </div>
            {Number(ccForm.statementAmount) > 0 && (
              <div className="pill-good tabular" style={{ alignSelf: 'flex-start' }}>
                Your liability share:{' '}
                {formatINR(
                  Math.max(
                    0,
                    (Number(ccForm.statementAmount) || 0) - (Number(ccForm.friendCoveredAmount) || 0)
                  )
                )}
                {Number(ccForm.friendCoveredAmount) >= Number(ccForm.statementAmount)
                  ? ' (100% covered by friend — excluded from your debt!)'
                  : ''}
              </div>
            )}
            <div className="form-row-2">
              <label>
                Billing Month
                <input
                  type="month"
                  value={ccForm.billingMonth}
                  onChange={(e) => setCcForm({ ...ccForm, billingMonth: e.target.value })}
                />
              </label>
              <label>
                Due Date
                <input
                  type="date"
                  value={ccForm.dueDate}
                  onChange={(e) => setCcForm({ ...ccForm, dueDate: e.target.value })}
                />
              </label>
            </div>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={ccForm.autoDeduplicateLinkedEmis}
                onChange={(e) =>
                  setCcForm({ ...ccForm, autoDeduplicateLinkedEmis: e.target.checked })
                }
              />
              <span>Auto-deduplicate Gadget EMIs billed on this card</span>
            </label>
            <div className="modal-actions">
              <button type="button" className="btn-ghost" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn-primary">
                {modal.editItem ? 'Update Statement' : 'Save Statement'}
              </button>
            </div>
          </form>
        )}

        {modal.kind === 'productEmi' && (
          <form onSubmit={submitEmi} className="modal-form">
            <h3>{modal.editItem ? 'Edit Gadget / Purchase EMI' : 'Add Gadget / Purchase EMI'}</h3>
            <label>
              Item Name
              <input
                required
                placeholder="e.g., iPhone 16 Pro / MacBook"
                value={emiForm.productName}
                onChange={(e) => setEmiForm({ ...emiForm, productName: e.target.value })}
              />
            </label>
            <label>
              Merchant / Lender
              <input
                placeholder="e.g., Amazon / HDFC No-Cost EMI"
                value={emiForm.merchantOrLender}
                onChange={(e) => setEmiForm({ ...emiForm, merchantOrLender: e.target.value })}
              />
            </label>
            <div className="form-row-3">
              <label>
                Monthly EMI (₹)
                <input
                  required
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  min="0.01"
                  value={emiForm.monthlyEmi}
                  onChange={(e) => setEmiForm({ ...emiForm, monthlyEmi: e.target.value })}
                />
              </label>
              <label>
                Start Month
                <input
                  required
                  type="month"
                  value={emiForm.startDate}
                  onChange={(e) => setEmiForm({ ...emiForm, startDate: e.target.value })}
                />
              </label>
              <label>
                Total Tenure (Mo)
                <input
                  required
                  type="number"
                  min="1"
                  placeholder="e.g. 12"
                  value={emiForm.totalMonths}
                  onChange={(e) => setEmiForm({ ...emiForm, totalMonths: e.target.value })}
                />
              </label>
            </div>
            <div className="pill-good tabular" style={{ alignSelf: 'flex-start' }}>
              Auto-calculated remaining: {computedEmiRemaining} / {emiForm.totalMonths || 0} months
            </div>
            <label>
              Payment Source
              <select
                value={emiForm.paymentSource}
                onChange={(e) =>
                  setEmiForm({
                    ...emiForm,
                    paymentSource: e.target.value as 'credit_card' | 'bank_nbfc',
                  })
                }
              >
                <option value="credit_card">Credit Card EMI (Can deduplicate with CC Bill)</option>
                <option value="bank_nbfc">Bank / NBFC Auto-Debit</option>
              </select>
            </label>
            {emiForm.paymentSource === 'credit_card' && (
              <>
                {activeBills.length > 0 ? (
                  <label>
                    Link to Credit Card Statement
                    <select
                      value={emiForm.creditCardBillId}
                      onChange={(e) => {
                        const bill = activeBills.find((b) => b.id === e.target.value);
                        setEmiForm({
                          ...emiForm,
                          creditCardBillId: e.target.value,
                          creditCardName: bill?.cardName || emiForm.creditCardName,
                        });
                      }}
                    >
                      <option value="">-- Match by Card Name --</option>
                      {activeBills.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.cardName} ({formatINR(b.statementAmount)})
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <label>
                    Credit Card Name
                    <input
                      placeholder="e.g., HDFC Millennia"
                      value={emiForm.creditCardName}
                      onChange={(e) => setEmiForm({ ...emiForm, creditCardName: e.target.value })}
                    />
                  </label>
                )}
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={emiForm.includedInCardBill}
                    onChange={(e) =>
                      setEmiForm({ ...emiForm, includedInCardBill: e.target.checked })
                    }
                  />
                  <span>Already included in Credit Card statement (deduplicate)</span>
                </label>
              </>
            )}
            <div className="modal-actions">
              <button type="button" className="btn-ghost" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn-primary">
                {modal.editItem ? 'Update EMI' : 'Save Gadget EMI'}
              </button>
            </div>
          </form>
        )}

        {modal.kind === 'loan' && (
          <form onSubmit={submitLoan} className="modal-form">
            <h3>{modal.editItem ? 'Edit Term / Personal Loan' : 'Add Term / Personal Loan'}</h3>
            <div className="form-row-2">
              <label>
                Loan Name
                <input
                  required
                  placeholder="e.g., SBI Home Loan"
                  value={loanForm.name}
                  onChange={(e) => setLoanForm({ ...loanForm, name: e.target.value })}
                />
              </label>
              <label>
                Loan Type
                <select
                  value={loanForm.loanType}
                  onChange={(e) =>
                    setLoanForm({ ...loanForm, loanType: e.target.value as LoanItem['loanType'] })
                  }
                >
                  <option value="Home">Home</option>
                  <option value="Car">Car / Bike</option>
                  <option value="Personal">Personal</option>
                  <option value="Education">Education</option>
                  <option value="Other">Other</option>
                </select>
              </label>
            </div>
            <div className="form-row-2">
              <label>
                Monthly EMI (₹)
                <input
                  required
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  min="0.01"
                  value={loanForm.monthlyEmi}
                  onChange={(e) => setLoanForm({ ...loanForm, monthlyEmi: e.target.value })}
                />
              </label>
              <label>
                Total Loan Amount (₹)
                <input
                  required
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  min="0"
                  placeholder="Sanctioned loan amount"
                  value={loanForm.totalLoanAmount}
                  onChange={(e) =>
                    setLoanForm({ ...loanForm, totalLoanAmount: e.target.value })
                  }
                />
              </label>
            </div>
            <div className="form-row-3">
              <label>
                Loan Start Month
                <input
                  required
                  type="month"
                  value={loanForm.startDate}
                  onChange={(e) => setLoanForm({ ...loanForm, startDate: e.target.value })}
                />
              </label>
              <label>
                Total Tenure (Mo)
                <input
                  required
                  type="number"
                  min="1"
                  placeholder="e.g. 36"
                  value={loanForm.tenureMonths}
                  onChange={(e) => setLoanForm({ ...loanForm, tenureMonths: e.target.value })}
                />
              </label>
              <label>
                Maturity Date (Opt.)
                <input
                  type="date"
                  value={loanForm.maturityDate}
                  onChange={(e) => setLoanForm({ ...loanForm, maturityDate: e.target.value })}
                />
              </label>
            </div>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={loanForm.useManualPrincipal}
                onChange={(e) =>
                  setLoanForm({ ...loanForm, useManualPrincipal: e.target.checked })
                }
              />
              <span>Enter exact Current Outstanding Balance manually (Education / Moratorium loan)</span>
            </label>
            {loanForm.useManualPrincipal && (
              <label>
                Current Outstanding Balance (₹)
                <input
                  required
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  min="0"
                  placeholder="e.g., 89435.81"
                  value={loanForm.manualPrincipal}
                  onChange={(e) => setLoanForm({ ...loanForm, manualPrincipal: e.target.value })}
                />
              </label>
            )}
            <div className="pill-good tabular" style={{ alignSelf: 'flex-start' }}>
              {loanForm.maturityDate ? `To ${loanForm.maturityDate}: ` : 'Auto: '}
              {computedLoanRemaining} mo left · Outstanding: {formatINR(computedLoanPrincipal)}
            </div>
            <div className="form-row-2">
              <label>
                Interest Rate (% p.a.)
                <input
                  required
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="e.g. 22.07"
                  value={loanForm.interestRate}
                  onChange={(e) => setLoanForm({ ...loanForm, interestRate: e.target.value })}
                />
              </label>
              <label>
                EMI Due Day
                <input
                  type="number"
                  min="1"
                  max="31"
                  value={loanForm.dueDay}
                  onChange={(e) => setLoanForm({ ...loanForm, dueDay: e.target.value })}
                />
              </label>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn-ghost" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn-primary">
                {modal.editItem ? 'Update Loan' : 'Save Loan'}
              </button>
            </div>
          </form>
        )}

        {modal.kind === 'rent' && (
          <form onSubmit={submitRent} className="modal-form">
            <h3>{modal.editItem ? 'Edit Housing / Rent' : 'Add Housing / Rent'}</h3>
            <label>
              Property / Label
              <input
                required
                placeholder="e.g., 2BHK Apartment — HSR Layout"
                value={rentForm.label}
                onChange={(e) => setRentForm({ ...rentForm, label: e.target.value })}
              />
            </label>
            <div className="form-row-3">
              <label>
                Monthly Rent (₹)
                <input
                  required
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  min="0"
                  value={rentForm.monthlyAmount}
                  onChange={(e) => setRentForm({ ...rentForm, monthlyAmount: e.target.value })}
                />
              </label>
              <label>
                Security Deposit (₹)
                <input
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  min="0"
                  value={rentForm.securityDeposit}
                  onChange={(e) => setRentForm({ ...rentForm, securityDeposit: e.target.value })}
                />
              </label>
              <label>
                Due Day
                <input
                  type="number"
                  min="1"
                  max="31"
                  value={rentForm.dueDay}
                  onChange={(e) => setRentForm({ ...rentForm, dueDay: e.target.value })}
                />
              </label>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn-ghost" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn-primary">
                {modal.editItem ? 'Update Rent' : 'Save Rent'}
              </button>
            </div>
          </form>
        )}

        {modal.kind === 'premium' && (
          <form onSubmit={submitPrem} className="modal-form">
            <h3>
              {modal.editItem ? 'Edit Insurance / Protection Plan' : 'Add Insurance / Protection Plan'}
            </h3>
            <div className="form-row-2">
              <label>
                Policy Name
                <input
                  required
                  placeholder="e.g., Star Health / Term Plan"
                  value={premForm.policyName}
                  onChange={(e) => setPremForm({ ...premForm, policyName: e.target.value })}
                />
              </label>
              <label>
                Category
                <select
                  value={premForm.category}
                  onChange={(e) =>
                    setPremForm({
                      ...premForm,
                      category: e.target.value as PremiumItem['category'],
                    })
                  }
                >
                  <option value="Health">Health</option>
                  <option value="Term Life">Term Life</option>
                  <option value="Motor">Motor / Vehicle</option>
                  <option value="Endowment/ULIP">Endowment / ULIP</option>
                  <option value="Other">Other</option>
                </select>
              </label>
            </div>
            <div className="form-row-3">
              <label>
                Billed Amount (₹)
                <input
                  required
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  min="0.01"
                  value={premForm.amount}
                  onChange={(e) => setPremForm({ ...premForm, amount: e.target.value })}
                />
              </label>
              <label>
                Frequency
                <select
                  value={premForm.frequency}
                  onChange={(e) =>
                    setPremForm({
                      ...premForm,
                      frequency: e.target.value as PremiumItem['frequency'],
                    })
                  }
                >
                  <option value="monthly">Monthly</option>
                  <option value="quarterly">Quarterly</option>
                  <option value="half_yearly">Half-Yearly</option>
                  <option value="annual">Annual</option>
                </select>
              </label>
              <label>
                Next Due Date
                <input
                  type="date"
                  value={premForm.nextDueDate}
                  onChange={(e) => setPremForm({ ...premForm, nextDueDate: e.target.value })}
                />
              </label>
            </div>
            {premForm.category === 'Endowment/ULIP' && (
              <>
                <div className="form-row-3">
                  <label>
                    Policy Start Date
                    <input
                      type="date"
                      value={premForm.startDate}
                      onChange={(e) => setPremForm({ ...premForm, startDate: e.target.value })}
                    />
                  </label>
                  <label>
                    Payout / Maturity Date
                    <input
                      type="date"
                      value={premForm.payoutDate}
                      onChange={(e) => setPremForm({ ...premForm, payoutDate: e.target.value })}
                    />
                  </label>
                  <label>
                    Expected Payout (₹)
                    <input
                      type="number"
                      step="0.01"
                      inputMode="decimal"
                      min="0"
                      placeholder="e.g., 500000"
                      value={premForm.expectedPayoutAmount}
                      onChange={(e) =>
                        setPremForm({ ...premForm, expectedPayoutAmount: e.target.value })
                      }
                    />
                  </label>
                </div>
                <div className="pill-good" style={{ alignSelf: 'flex-start' }}>
                  Accrued Endowment value reflects under Wealth &amp; Net Worth (locked until maturity).
                </div>
              </>
            )}
            <div className="modal-actions">
              <button type="button" className="btn-ghost" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn-primary">
                {modal.editItem ? 'Update Policy' : 'Save Policy'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
