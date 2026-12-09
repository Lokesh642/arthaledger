import React, { useMemo, useState } from 'react';
import { Bike, Fuel, MapPin, Plane, Plus, Trash2, Utensils, Wrench } from 'lucide-react';
import { computeOtherExpensesSummary, formatINR } from '../../shared/financeEngine';
import type {
  CollectionName,
  FinancialReport,
  Ledger,
  OtherExpenseItem,
  QuickCommerceOrderItem,
} from '../types/finance';
import { DonutBreakdown } from './Charts';
import { QuickCommerceTab } from './QuickCommerceTab';

interface Props {
  ledger: Ledger;
  report: FinancialReport;
  onAdd: <T extends object>(collection: CollectionName, item: T) => Promise<void>;
  onBulkAddQc: (items: Array<Omit<QuickCommerceOrderItem, 'id'>>) => Promise<void>;
  onDelete: (collection: CollectionName, id: string) => Promise<void>;
}

const EXPENSE_COLORS: Record<string, string> = {
  'Bike Maintenance': '#f59e0b',
  Fuel: '#fb923c',
  'Travel & Commute': '#38bdf8',
  'Trips & Holidays': '#a855f7',
  'Utilities & Bills': '#10b981',
  'Shopping & Other': '#ec4899',
};

export const ExpensesTab: React.FC<Props> = ({
  ledger,
  report,
  onAdd,
  onBulkAddQc,
  onDelete,
}) => {
  const [view, setView] = useState<'lifestyle' | 'quickcommerce'>('lifestyle');
  const [selectedMonth, setSelectedMonth] = useState<string>(report.activeMonth);
  const [catFilter, setCatFilter] = useState<string>('ALL');

  const [form, setForm] = useState({
    title: '',
    category: 'Bike Maintenance' as OtherExpenseItem['category'],
    amount: '',
    date: new Date().toISOString().slice(0, 10),
    notes: '',
  });

  const expenses = ledger.otherExpenses || [];

  const availableMonths = useMemo(() => {
    const set = new Set<string>([report.activeMonth]);
    for (const e of expenses) {
      if (e.date?.length >= 7) set.add(e.date.slice(0, 7));
    }
    return Array.from(set).sort().reverse();
  }, [expenses, report.activeMonth]);

  const summary = useMemo(
    () => computeOtherExpensesSummary(expenses, selectedMonth || undefined),
    [expenses, selectedMonth]
  );

  const visibleExpenses = useMemo(() => {
    return expenses
      .filter((e) => (!selectedMonth ? true : e.date.startsWith(selectedMonth)))
      .filter((e) => (catFilter === 'ALL' ? true : e.category === catFilter))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [expenses, selectedMonth, catFilter]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    await onAdd<Omit<OtherExpenseItem, 'id'>>('otherExpenses', {
      title: form.title.trim(),
      category: form.category,
      amount: Number(form.amount) || 0,
      date: form.date,
      notes: form.notes.trim(),
    });
    setForm({ ...form, title: '', amount: '', notes: '' });
  };

  const slices = Object.entries(summary.byCategory).map(([label, value]) => ({
    label,
    value,
    color: EXPENSE_COLORS[label] || '#64748b',
  }));

  const salaryPct =
    report.cashflow.monthlyIncome > 0
      ? (summary.totalSpend / report.cashflow.monthlyIncome) * 100
      : 0;

  return (
    <div className="tab-stack">
      {/* Sub-view Switcher */}
      <div className="action-toolbar">
        <div className="filter-pills">
          <button
            className={`filter-pill ${view === 'lifestyle' ? 'active' : ''}`}
            onClick={() => setView('lifestyle')}
          >
            <Bike size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
            Bike, Fuel, Travel &amp; Trips ({formatINR(report.otherExpenses.totalSpend)})
          </button>
          <button
            className={`filter-pill ${view === 'quickcommerce' ? 'active' : ''}`}
            onClick={() => setView('quickcommerce')}
          >
            <Utensils size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
            Swiggy &amp; Zepto ({formatINR(report.quickCommerce.totalSpend)})
          </button>
        </div>
      </div>

      {view === 'quickcommerce' ? (
        <QuickCommerceTab
          ledger={ledger}
          report={report}
          onAdd={onAdd}
          onBulkAdd={onBulkAddQc}
          onDelete={onDelete}
        />
      ) : (
        <>
          {/* KPI Strip */}
          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-head">
                <span>Bike Maintenance</span>
                <Wrench size={17} className="icon-amber" />
              </div>
              <div className="kpi-value tabular">
                {formatINR(summary.byCategory['Bike Maintenance'] || 0)}
              </div>
              <div className="kpi-sub">Service, oil, tyres &amp; spares</div>
            </div>

            <div className="kpi-card">
              <div className="kpi-head">
                <span>Fuel</span>
                <Fuel size={17} className="icon-orange" />
              </div>
              <div className="kpi-value tabular">{formatINR(summary.byCategory['Fuel'] || 0)}</div>
              <div className="kpi-sub">Petrol &amp; rides ({selectedMonth || 'All'})</div>
            </div>

            <div className="kpi-card">
              <div className="kpi-head">
                <span>Travel &amp; Trips</span>
                <Plane size={17} className="icon-indigo" />
              </div>
              <div className="kpi-value tabular">{formatINR(summary.travelAndTripsTotal)}</div>
              <div className="kpi-sub">Commute, flights, stays &amp; trips</div>
            </div>

            <div className="kpi-card">
              <div className="kpi-head">
                <span>Total Other Expenses</span>
                <MapPin size={17} className="icon-sky" />
              </div>
              <div className="kpi-value tabular">{formatINR(summary.totalSpend)}</div>
              <div className="kpi-sub">
                {summary.count} entries · {salaryPct.toFixed(1)}% of salary
              </div>
            </div>
          </div>

          {/* Add Expense + Breakdown */}
          <div className="two-col-grid">
            <section className="card">
              <div className="card-header">
                <div>
                  <h2>Log Bike, Fuel, Travel &amp; Other Expense</h2>
                  <p className="muted-sm">
                    Automatically factored into your Salary &amp; Stability Report
                  </p>
                </div>
              </div>
              <form onSubmit={handleAdd} className="modal-form">
                <div className="form-row-2">
                  <label>
                    Category
                    <select
                      value={form.category}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          category: e.target.value as OtherExpenseItem['category'],
                        })
                      }
                    >
                      <option value="Bike Maintenance">Bike Maintenance</option>
                      <option value="Fuel">Fuel</option>
                      <option value="Travel & Commute">Travel &amp; Commute</option>
                      <option value="Trips & Holidays">Trips &amp; Holidays</option>
                      <option value="Utilities & Bills">Utilities &amp; Bills</option>
                      <option value="Shopping & Other">Shopping &amp; Other</option>
                    </select>
                  </label>
                  <label>
                    Amount (₹)
                    <input
                      required
                      type="number"
                      min="1"
                      value={form.amount}
                      onChange={(e) => setForm({ ...form, amount: e.target.value })}
                    />
                  </label>
                </div>

                <label>
                  Title / Description
                  <input
                    required
                    placeholder="e.g., Bike Chain & Oil Service / HP Petrol / Goa Trip"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                  />
                </label>

                <div className="form-row-2">
                  <label>
                    Date
                    <input
                      type="date"
                      value={form.date}
                      onChange={(e) => setForm({ ...form, date: e.target.value })}
                    />
                  </label>
                  <label>
                    Notes (Optional)
                    <input
                      placeholder="e.g., Odometer 14,200 km / Split stay"
                      value={form.notes}
                      onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    />
                  </label>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" className="btn-primary">
                    <Plus size={15} /> Add Expense
                  </button>
                </div>
              </form>
            </section>

            <section className="card">
              <div className="card-header">
                <div>
                  <h2>Expense Category Breakdown</h2>
                  <p className="muted-sm">
                    {salaryPct.toFixed(1)}% of monthly income ({selectedMonth || 'All Months'})
                  </p>
                </div>
              </div>
              <DonutBreakdown
                slices={slices}
                centerLabel={selectedMonth || 'All Months'}
                centerValue={formatINR(summary.totalSpend)}
              />
            </section>
          </div>

          {/* Expense Log */}
          <section className="card">
            <div className="card-header">
              <div>
                <h3>Expense Log ({visibleExpenses.length})</h3>
                <p className="muted-sm">Track vehicle upkeep, fuel burn &amp; trip spending</p>
              </div>
              <div className="filter-controls">
                <select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="compact-select"
                >
                  <option value="">All Months</option>
                  {availableMonths.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
                <select
                  value={catFilter}
                  onChange={(e) => setCatFilter(e.target.value)}
                  className="compact-select"
                >
                  <option value="ALL">All Categories</option>
                  <option value="Bike Maintenance">Bike Maintenance</option>
                  <option value="Fuel">Fuel</option>
                  <option value="Travel & Commute">Travel &amp; Commute</option>
                  <option value="Trips & Holidays">Trips &amp; Holidays</option>
                  <option value="Utilities & Bills">Utilities &amp; Bills</option>
                  <option value="Shopping & Other">Shopping &amp; Other</option>
                </select>
              </div>
            </div>

            {visibleExpenses.length === 0 ? (
              <p className="empty-state">No expenses logged for this filter.</p>
            ) : (
              <div className="table-wrap">
                <table className="data-table responsive-cards">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Category</th>
                      <th>Description</th>
                      <th>Amount</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleExpenses.map((exp) => (
                      <tr key={exp.id}>
                        <td data-label="Date" className="tabular">
                          {exp.date}
                        </td>
                        <td data-label="Category">
                          <span className="pill-neutral">{exp.category}</span>
                        </td>
                        <td data-label="Description">
                          <strong>{exp.title}</strong>
                          {exp.notes && <div className="muted-xs">{exp.notes}</div>}
                        </td>
                        <td data-label="Amount" className="tabular">
                          <strong>{formatINR(exp.amount)}</strong>
                        </td>
                        <td data-label="Remove">
                          <button
                            className="icon-btn-danger"
                            onClick={() => onDelete('otherExpenses', exp.id)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};
