import React, { useMemo, useState } from 'react';
import { ClipboardPaste, Moon, Pencil, Plus, ShoppingBag, Trash2, Utensils, Zap } from 'lucide-react';
import { computeQuickCommerceSummary, formatINR, formatMonthLabel } from '../../shared/financeEngine';
import { api } from '../api/client';
import type {
  CollectionName,
  FinancialReport,
  Ledger,
  QuickCommerceOrderItem,
} from '../types/finance';
import { DonutBreakdown } from './Charts';

interface Props {
  ledger: Ledger;
  report: FinancialReport;
  onAdd: <T extends object>(collection: CollectionName, item: T) => Promise<void>;
  onUpdate: <T extends object>(
    collection: CollectionName,
    id: string,
    patch: Partial<T>
  ) => Promise<void>;
  onBulkAdd: (items: Array<Omit<QuickCommerceOrderItem, 'id'>>) => Promise<void>;
  onDelete: (collection: CollectionName, id: string) => Promise<void>;
}

export const QuickCommerceTab: React.FC<Props> = ({
  ledger,
  report,
  onAdd,
  onUpdate,
  onBulkAdd,
  onDelete,
}) => {
  const [selectedMonth, setSelectedMonth] = useState<string>(report.activeMonth);
  const [platformFilter, setPlatformFilter] = useState<string>('ALL');
  const [showImport, setShowImport] = useState(false);
  const [editingOrder, setEditingOrder] = useState<QuickCommerceOrderItem | null>(null);
  const [pasteText, setPasteText] = useState(
    'Swiggy - Dominoz Pizza - ₹520 - 2026-12-08\nZepto - Groceries Milk & Bread - ₹390 - 2026-12-09\nSwiggy Instamart | Late night chocolate & ice cream | 310'
  );
  const [parsedPreview, setParsedPreview] = useState<Array<Omit<QuickCommerceOrderItem, 'id'>>>([]);

  const [form, setForm] = useState({
    platform: 'Swiggy Food' as QuickCommerceOrderItem['platform'],
    title: '',
    category: 'Meals / Restaurant' as QuickCommerceOrderItem['category'],
    amount: '',
    feesAndTip: '35',
    date: new Date().toISOString().slice(0, 10),
    isLateNight: false,
  });

  const activeOrders = useMemo(
    () => ledger.quickCommerceOrders.filter((o) => !o.deletedAt),
    [ledger.quickCommerceOrders]
  );

  const availableMonths = useMemo(() => {
    const set = new Set<string>([report.activeMonth]);
    for (const o of activeOrders) {
      if (o.date?.length >= 7) set.add(o.date.slice(0, 7));
    }
    return Array.from(set).sort().reverse();
  }, [activeOrders, report.activeMonth]);

  const monthSummary = useMemo(
    () => computeQuickCommerceSummary(activeOrders, selectedMonth || undefined),
    [activeOrders, selectedMonth]
  );

  const visibleOrders = useMemo(() => {
    return activeOrders
      .filter((o) => (!selectedMonth ? true : o.date.startsWith(selectedMonth)))
      .filter((o) => (platformFilter === 'ALL' ? true : o.platform === platformFilter))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [activeOrders, selectedMonth, platformFilter]);

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOrder) return;
    await onUpdate<QuickCommerceOrderItem>('quickCommerceOrders', editingOrder.id, {
      platform: editingOrder.platform,
      title: editingOrder.title.trim(),
      category: editingOrder.category,
      amount: Number(editingOrder.amount) || 0,
      feesAndTip: Number(editingOrder.feesAndTip) || 0,
      date: editingOrder.date,
      isLateNight: editingOrder.isLateNight || editingOrder.category === 'Late-Night Impulse',
    });
    setEditingOrder(null);
  };

  const handleAddOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    await onAdd<Omit<QuickCommerceOrderItem, 'id'>>('quickCommerceOrders', {
      platform: form.platform,
      title: form.title.trim(),
      category: form.category,
      amount: Number(form.amount) || 0,
      feesAndTip: Number(form.feesAndTip) || 0,
      date: form.date,
      isLateNight: form.isLateNight || form.category === 'Late-Night Impulse',
    });
    setForm({ ...form, title: '', amount: '' });
  };

  const handleParse = async () => {
    const res = await api.parseQuickCommerce(pasteText);
    setParsedPreview(res.items);
  };

  const handleConfirmImport = async () => {
    if (parsedPreview.length === 0) return;
    await onBulkAdd(parsedPreview);
    setParsedPreview([]);
    setShowImport(false);
  };

  const platformSlices = [
    { label: 'Swiggy Food', value: monthSummary.swiggyFoodTotal, color: '#f97316' },
    { label: 'Swiggy Instamart', value: monthSummary.swiggyInstamartTotal, color: '#14b8a6' },
    { label: 'Zomato', value: monthSummary.zomatoTotal, color: '#ef4444' },
    { label: 'Zepto', value: monthSummary.zeptoTotal, color: '#8b5cf6' },
  ];

  const incomePct =
    report.profile.monthlyIncome > 0
      ? (monthSummary.totalSpend / report.profile.monthlyIncome) * 100
      : 0;

  return (
    <div className="tab-stack">
      {/* Top KPI Cards */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-head">
            <span>Swiggy &amp; Zomato</span>
            <Utensils size={17} className="icon-orange" />
          </div>
          <div className="kpi-value tabular">
            {formatINR(monthSummary.swiggyFoodTotal + monthSummary.zomatoTotal)}
          </div>
          <div className="kpi-sub">
            Swiggy {monthSummary.swiggyFoodCount} · Zomato {monthSummary.zomatoCount}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-head">
            <span>Swiggy Instamart</span>
            <ShoppingBag size={17} className="icon-amber" />
          </div>
          <div className="kpi-value tabular">{formatINR(monthSummary.swiggyInstamartTotal)}</div>
          <div className="kpi-sub">
            {monthSummary.swiggyInstamartCount} quick-grocery{' '}
            {monthSummary.swiggyInstamartCount === 1 ? 'order' : 'orders'}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-head">
            <span>Zepto</span>
            <Zap size={17} style={{ color: '#7c3aed' }} />
          </div>
          <div className="kpi-value tabular">{formatINR(monthSummary.zeptoTotal)}</div>
          <div className="kpi-sub">{monthSummary.zeptoCount} 10-min orders</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-head">
            <span>Impulse & Fees</span>
            <Moon size={17} className="icon-rose" />
          </div>
          <div className="kpi-value tabular">{formatINR(monthSummary.impulseTotal)}</div>
          <div className="kpi-sub">
            {monthSummary.impulseCount} impulse orders · Fees {formatINR(monthSummary.feesTotal)}
          </div>
        </div>
      </div>

      {/* Add Order + Platform Breakdown */}
      <div className="two-col-grid">
        <section className="card">
          <div className="card-header">
            <div>
              <h2>Log Swiggy / Zepto Order</h2>
              <p className="muted-sm">Track meals, groceries, cravings & platform fees</p>
            </div>
            <button className="btn-outline-sm" onClick={() => setShowImport(!showImport)}>
              <ClipboardPaste size={14} /> Bulk Paste / CSV
            </button>
          </div>

          <form onSubmit={handleAddOrder} className="modal-form">
            <div className="form-row-2">
              <label>
                Platform
                <select
                  value={form.platform}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      platform: e.target.value as QuickCommerceOrderItem['platform'],
                    })
                  }
                >
                  <option value="Swiggy Food">Swiggy Food</option>
                  <option value="Swiggy Instamart">Swiggy Instamart</option>
                  <option value="Zomato">Zomato</option>
                  <option value="Zepto">Zepto</option>
                </select>
              </label>
              <label>
                Category
                <select
                  value={form.category}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      category: e.target.value as QuickCommerceOrderItem['category'],
                    })
                  }
                >
                  <option value="Meals / Restaurant">Meals / Restaurant</option>
                  <option value="Groceries & Essentials">Groceries & Essentials</option>
                  <option value="Snacks & Cravings">Snacks & Cravings</option>
                  <option value="Coffee / Beverages">Coffee / Beverages</option>
                  <option value="Late-Night Impulse">Late-Night Impulse</option>
                </select>
              </label>
            </div>

            <label>
              Order Description / Restaurant / Items
              <input
                required
                placeholder="e.g., Empire Restaurant / Zepto Veggies & Curd"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </label>

            <div className="form-row-3">
              <label>
                Total Paid (₹)
                <input
                  required
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  min="0.01"
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                />
              </label>
              <label>
                Fees &amp; Tip Included (₹)
                <input
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  min="0"
                  value={form.feesAndTip}
                  onChange={(e) => setForm({ ...form, feesAndTip: e.target.value })}
                />
              </label>
              <label>
                Date
                <input
                  type="date"
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                />
              </label>
            </div>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={form.isLateNight}
                onChange={(e) => setForm({ ...form, isLateNight: e.target.checked })}
              />
              <span>Late-night order (after 10:30 PM)</span>
            </label>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="btn-primary">
                <Plus size={15} /> Add Order
              </button>
            </div>
          </form>
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h2>Platform & Pace Analysis</h2>
              <p className="muted-sm">
                {incomePct.toFixed(1)}% of monthly income · Annualized pace:{' '}
                <strong>{formatINR(monthSummary.projectedAnnualSpend)}/yr</strong>
              </p>
            </div>
          </div>

          <DonutBreakdown
            slices={platformSlices}
            centerLabel={formatMonthLabel(selectedMonth || undefined)}
            centerValue={formatINR(monthSummary.totalSpend)}
          />

          <div className="category-bars">
            {Object.entries(monthSummary.byCategory)
              .sort((a, b) => b[1] - a[1])
              .map(([cat, amt]) => (
                <div key={cat} className="pillar-row">
                  <div className="pillar-labels">
                    <span>{cat}</span>
                    <strong className="tabular">{formatINR(amt)}</strong>
                  </div>
                  <div className="progress-track sm">
                    <div
                      className="progress-fill"
                      style={{
                        width: `${monthSummary.totalSpend > 0 ? (amt / monthSummary.totalSpend) * 100 : 0}%`,
                        backgroundColor:
                          cat === 'Groceries & Essentials' ? '#059669' : '#f97316',
                      }}
                    />
                  </div>
                </div>
              ))}
          </div>
        </section>
      </div>

      {/* Smart Bulk Paste Importer */}
      {showImport && (
        <section className="card">
          <div className="card-header">
            <div>
              <h3>Smart Paste / CSV Order Importer</h3>
              <p className="muted-sm">
                Paste lines from bank statements, emails, or notes — automatically detects Swiggy Food,
                Swiggy Instamart, Zepto, dates, amounts & impulse tags.
              </p>
            </div>
          </div>
          <textarea
            rows={4}
            className="paste-area"
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
          />
          <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
            <button className="btn-outline-sm" onClick={handleParse}>
              Parse Lines
            </button>
            {parsedPreview.length > 0 && (
              <button className="btn-primary-sm" onClick={handleConfirmImport}>
                Import {parsedPreview.length} Parsed Orders
              </button>
            )}
          </div>
          {parsedPreview.length > 0 && (
            <div className="table-wrap" style={{ marginTop: 12 }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Platform</th>
                    <th>Title</th>
                    <th>Category</th>
                    <th>Date</th>
                    <th>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {parsedPreview.map((item, idx) => (
                    <tr key={idx}>
                      <td>{item.platform}</td>
                      <td>{item.title}</td>
                      <td>{item.category}</td>
                      <td className="tabular">{item.date}</td>
                      <td className="tabular">{formatINR(item.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Order History Table */}
      <section className="card">
        <div className="card-header">
          <div>
            <h3>Order Log ({visibleOrders.length})</h3>
            <p className="muted-sm">
              Average order value: {formatINR(monthSummary.averageOrderValue)}
            </p>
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
                  {formatMonthLabel(m)}
                </option>
              ))}
            </select>
            <select
              value={platformFilter}
              onChange={(e) => setPlatformFilter(e.target.value)}
              className="compact-select"
            >
              <option value="ALL">All Platforms</option>
              <option value="Swiggy Food">Swiggy Food</option>
              <option value="Swiggy Instamart">Swiggy Instamart</option>
              <option value="Zomato">Zomato</option>
              <option value="Zepto">Zepto</option>
            </select>
          </div>
        </div>

        {visibleOrders.length === 0 ? (
          <p className="empty-state">No Swiggy or Zepto orders match this filter.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table responsive-cards">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Platform</th>
                  <th>Order</th>
                  <th>Category</th>
                  <th>Amount</th>
                  <th>Fees/Tip</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleOrders.map((order) => (
                  <tr key={order.id}>
                    <td data-label="Date" className="tabular" style={{ whiteSpace: 'nowrap' }}>
                      {order.date}
                    </td>
                    <td data-label="Platform">
                      <span
                        className={`platform-badge ${
                          order.platform === 'Zepto' ? 'zepto' : 'swiggy'
                        }`}
                      >
                        {order.platform}
                      </span>
                    </td>
                    <td data-label="Order">
                      <strong>{order.title}</strong>
                      {order.isLateNight && (
                        <span className="late-tag">
                          <Moon size={11} /> Late night
                        </span>
                      )}
                    </td>
                    <td data-label="Category">{order.category}</td>
                    <td data-label="Amount" className="tabular">
                      <strong>{formatINR(order.amount)}</strong>
                    </td>
                    <td data-label="Fees" className="tabular muted-sm">
                      {formatINR(order.feesAndTip)}
                    </td>
                    <td data-label="Actions">
                      <div className="row-actions">
                        <button
                          className="icon-btn"
                          title="Edit order"
                          onClick={() => setEditingOrder({ ...order })}
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          className="icon-btn-danger"
                          onClick={() => onDelete('quickCommerceOrders', order.id)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editingOrder && (
        <div className="modal-backdrop" onClick={() => setEditingOrder(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <form onSubmit={handleSaveEdit} className="modal-form">
              <h3>Edit Swiggy / Zepto Order</h3>
              <div className="form-row-2">
                <label>
                  Platform
                  <select
                    value={editingOrder.platform}
                    onChange={(e) =>
                      setEditingOrder({
                        ...editingOrder,
                        platform: e.target.value as QuickCommerceOrderItem['platform'],
                      })
                    }
                  >
                    <option value="Swiggy Food">Swiggy Food</option>
                    <option value="Swiggy Instamart">Swiggy Instamart</option>
                    <option value="Zomato">Zomato</option>
                    <option value="Zepto">Zepto</option>
                  </select>
                </label>
                <label>
                  Category
                  <select
                    value={editingOrder.category}
                    onChange={(e) =>
                      setEditingOrder({
                        ...editingOrder,
                        category: e.target.value as QuickCommerceOrderItem['category'],
                      })
                    }
                  >
                    <option value="Meals / Restaurant">Meals / Restaurant</option>
                    <option value="Groceries & Essentials">Groceries &amp; Essentials</option>
                    <option value="Snacks & Cravings">Snacks &amp; Cravings</option>
                    <option value="Coffee / Beverages">Coffee / Beverages</option>
                    <option value="Late-Night Impulse">Late-Night Impulse</option>
                  </select>
                </label>
              </div>
              <label>
                Order Description
                <input
                  required
                  value={editingOrder.title}
                  onChange={(e) => setEditingOrder({ ...editingOrder, title: e.target.value })}
                />
              </label>
              <div className="form-row-3">
                <label>
                  Amount (₹)
                  <input
                    required
                    type="number"
                    step="0.01"
                    inputMode="decimal"
                    min="0.01"
                    value={editingOrder.amount}
                    onChange={(e) =>
                      setEditingOrder({ ...editingOrder, amount: Number(e.target.value) || 0 })
                    }
                  />
                </label>
                <label>
                  Fees &amp; Tip (₹)
                  <input
                    type="number"
                    step="0.01"
                    inputMode="decimal"
                    min="0"
                    value={editingOrder.feesAndTip}
                    onChange={(e) =>
                      setEditingOrder({ ...editingOrder, feesAndTip: Number(e.target.value) || 0 })
                    }
                  />
                </label>
                <label>
                  Date
                  <input
                    type="date"
                    value={editingOrder.date}
                    onChange={(e) => setEditingOrder({ ...editingOrder, date: e.target.value })}
                  />
                </label>
              </div>
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => setEditingOrder(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  Update Order
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
