import React, { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, CheckCircle2, Pencil, Plus, Trash2, Users } from 'lucide-react';
import { formatINR } from '../../shared/financeEngine';
import type { CollectionName, FinancialReport, FriendLedgerItem, Ledger } from '../types/finance';

interface Props {
  ledger: Ledger;
  report: FinancialReport;
  onAdd: <T extends object>(collection: CollectionName, item: T) => Promise<void>;
  onUpdate: <T extends object>(collection: CollectionName, id: string, patch: Partial<T>) => Promise<void>;
  onDelete: (collection: CollectionName, id: string) => Promise<void>;
}

export const FriendsTab: React.FC<Props> = ({ ledger, report, onAdd, onUpdate, onDelete }) => {
  const { friends } = report;
  const transactions = useMemo(
    () => (ledger.friendTransactions || []).filter((t) => !t.deletedAt),
    [ledger.friendTransactions]
  );
  const [statusFilter, setStatusFilter] = useState<'pending' | 'settled' | 'all'>('pending');
  const [editingTx, setEditingTx] = useState<FriendLedgerItem | null>(null);

  const [form, setForm] = useState({
    friendName: '',
    direction: 'give' as 'give' | 'owe',
    amount: '',
    reason: '',
    date: new Date().toISOString().slice(0, 10),
    dueDate: '',
  });

  const visibleTx = useMemo(() => {
    return transactions
      .filter((t) => (statusFilter === 'all' ? true : t.status === statusFilter))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [transactions, statusFilter]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    await onAdd<Omit<FriendLedgerItem, 'id'>>('friendTransactions', {
      friendName: form.friendName.trim(),
      direction: form.direction,
      amount: Number(form.amount) || 0,
      reason: form.reason.trim() || 'Shared expense',
      date: form.date,
      dueDate: form.dueDate || undefined,
      status: 'pending',
    });
    setForm({ ...form, friendName: '', amount: '', reason: '', dueDate: '' });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTx) return;
    await onUpdate<FriendLedgerItem>('friendTransactions', editingTx.id, {
      friendName: editingTx.friendName.trim(),
      direction: editingTx.direction,
      amount: Number(editingTx.amount) || 0,
      reason: editingTx.reason.trim(),
      date: editingTx.date,
      dueDate: editingTx.dueDate || undefined,
    });
    setEditingTx(null);
  };

  const handleSettleWithFriend = async (friendName: string) => {
    const matching = transactions.filter(
      (t) =>
        t.status === 'pending' &&
        t.friendName.trim().toLowerCase() === friendName.trim().toLowerCase()
    );
    for (const item of matching) {
      await onUpdate<FriendLedgerItem>('friendTransactions', item.id, {
        status: 'settled',
        settledDate: new Date().toISOString().slice(0, 10),
      });
    }
  };

  return (
    <div className="tab-stack">
      {/* KPI Cards */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-head">
            <span>To Get Back (Receivable)</span>
            <ArrowDownLeft size={17} className="icon-emerald" />
          </div>
          <div className="kpi-value tabular text-emerald">
            {formatINR(friends.totalToGetBack)}
          </div>
          <div className="kpi-sub">Money you lent or paid for friends</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-head">
            <span>To Give Back (Payable)</span>
            <ArrowUpRight size={17} className="icon-rose" />
          </div>
          <div className="kpi-value tabular text-rose">{formatINR(friends.totalToGiveBack)}</div>
          <div className="kpi-sub">Money you owe friends</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-head">
            <span>Net Friend Balance</span>
            <Users size={17} className="icon-indigo" />
          </div>
          <div
            className={`kpi-value tabular ${
              friends.netFriendBalance >= 0 ? 'text-emerald' : 'text-rose'
            }`}
          >
            {friends.netFriendBalance >= 0 ? '+' : ''}
            {formatINR(friends.netFriendBalance)}
          </div>
          <div className="kpi-sub">
            {friends.netFriendBalance >= 0 ? 'Net receivable to you' : 'Net payable by you'}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-head">
            <span>Pending / Settled</span>
            <CheckCircle2 size={17} className="icon-sky" />
          </div>
          <div className="kpi-value tabular">{friends.pendingCount} open</div>
          <div className="kpi-sub">{friends.settledCount} settled transactions</div>
        </div>
      </div>

      {/* Add Entry + Per-Friend Netting */}
      <div className="two-col-grid">
        <section className="card">
          <div className="card-header">
            <div>
              <h2>Add Give / Get Back Entry</h2>
              <p className="muted-sm">
                Track trip splits, UPI transfers &amp; shared bills with friends
              </p>
            </div>
          </div>

          <form onSubmit={handleAdd} className="modal-form">
            <div className="form-row-2">
              <label>
                Friend&apos;s Name
                <input
                  required
                  placeholder="e.g., Arjun / Karthik"
                  value={form.friendName}
                  onChange={(e) => setForm({ ...form, friendName: e.target.value })}
                />
              </label>
              <label>
                Transaction Type
                <select
                  value={form.direction}
                  onChange={(e) =>
                    setForm({ ...form, direction: e.target.value as 'give' | 'owe' })
                  }
                >
                  <option value="give">I Paid / Lent (To Get Back)</option>
                  <option value="owe">Friend Paid / Borrowed (To Give Back)</option>
                </select>
              </label>
            </div>

            <div className="form-row-2">
              <label>
                Amount (₹)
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
                Reason
                <input
                  required
                  placeholder="e.g., Chikmagalur trip / Dinner split"
                  value={form.reason}
                  onChange={(e) => setForm({ ...form, reason: e.target.value })}
                />
              </label>
            </div>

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
                Expected Return Date (Optional)
                <input
                  type="date"
                  value={form.dueDate}
                  onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                />
              </label>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="btn-primary">
                <Plus size={15} /> Save Entry
              </button>
            </div>
          </form>
        </section>

        {/* Per-Friend Netting Summary */}
        <section className="card">
          <div className="card-header">
            <div>
              <h2>Net Balance Per Friend</h2>
              <p className="muted-sm">Automatically cancels out mutual give &amp; take entries</p>
            </div>
          </div>

          {friends.byFriend.length === 0 ? (
            <p className="empty-state">All settled up! No pending balances with friends.</p>
          ) : (
            <div className="compact-list">
              {friends.byFriend.map((row) => (
                <div key={row.friendName} className="compact-item">
                  <div>
                    <strong>{row.friendName}</strong>
                    <div className="muted-xs tabular">
                      Get back {formatINR(row.toGetBack)} · Give back {formatINR(row.toGiveBack)} (
                      {row.pendingCount} open)
                    </div>
                  </div>
                  <div className="compact-right">
                    <span className={row.netBalance >= 0 ? 'pill-good' : 'pill-danger'}>
                      {row.netBalance >= 0
                        ? `Owes you ${formatINR(row.netBalance)}`
                        : `You owe ${formatINR(Math.abs(row.netBalance))}`}
                    </span>
                    <button
                      className="btn-outline-sm"
                      onClick={() => handleSettleWithFriend(row.friendName)}
                    >
                      Settle All
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Transaction Ledger */}
      <section className="card">
        <div className="card-header">
          <div>
            <h3>Friend Transaction Log ({visibleTx.length})</h3>
            <p className="muted-sm">Tap status to mark a split as settled or reopen</p>
          </div>
          <div className="filter-pills">
            {(['pending', 'settled', 'all'] as const).map((st) => (
              <button
                key={st}
                className={`filter-pill ${statusFilter === st ? 'active' : ''}`}
                onClick={() => setStatusFilter(st)}
              >
                {st === 'pending' ? 'Pending' : st === 'settled' ? 'Settled' : 'All'}
              </button>
            ))}
          </div>
        </div>

        {visibleTx.length === 0 ? (
          <p className="empty-state">No friend transactions match this filter.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table responsive-cards">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Friend</th>
                  <th>Type</th>
                  <th>Reason</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {visibleTx.map((tx) => (
                  <tr key={tx.id}>
                    <td data-label="Date" className="tabular">
                      {tx.date}
                      {tx.dueDate && tx.status === 'pending' && (
                        <div className="muted-xs">Due {tx.dueDate}</div>
                      )}
                    </td>
                    <td data-label="Friend">
                      <strong>{tx.friendName}</strong>
                    </td>
                    <td data-label="Type">
                      <span className={tx.direction === 'give' ? 'pill-good' : 'pill-danger'}>
                        {tx.direction === 'give' ? 'To Get Back' : 'To Give Back'}
                      </span>
                    </td>
                    <td data-label="Reason">{tx.reason}</td>
                    <td data-label="Amount" className="tabular">
                      <strong>{formatINR(tx.amount)}</strong>
                    </td>
                    <td data-label="Status">
                      <button
                        className={`status-btn ${tx.status === 'settled' ? 'paid' : 'unpaid'}`}
                        onClick={() =>
                          onUpdate<FriendLedgerItem>('friendTransactions', tx.id, {
                            status: tx.status === 'settled' ? 'pending' : 'settled',
                            settledDate:
                              tx.status === 'settled'
                                ? undefined
                                : new Date().toISOString().slice(0, 10),
                          })
                        }
                      >
                        {tx.status === 'settled' ? 'Settled ✓' : 'Mark Settled'}
                      </button>
                    </td>
                    <td data-label="Actions">
                      <div className="row-actions">
                        <button
                          className="icon-btn"
                          title="Edit entry"
                          onClick={() => setEditingTx({ ...tx })}
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          className="icon-btn-danger"
                          onClick={() => onDelete('friendTransactions', tx.id)}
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

      {editingTx && (
        <div className="modal-backdrop" onClick={() => setEditingTx(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <form onSubmit={handleSaveEdit} className="modal-form">
              <h3>Edit Friend Entry</h3>
              <div className="form-row-2">
                <label>
                  Friend&apos;s Name
                  <input
                    required
                    value={editingTx.friendName}
                    onChange={(e) => setEditingTx({ ...editingTx, friendName: e.target.value })}
                  />
                </label>
                <label>
                  Type
                  <select
                    value={editingTx.direction}
                    onChange={(e) =>
                      setEditingTx({ ...editingTx, direction: e.target.value as 'give' | 'owe' })
                    }
                  >
                    <option value="give">I Paid / Lent (To Get Back)</option>
                    <option value="owe">Friend Paid (To Give Back)</option>
                  </select>
                </label>
              </div>
              <div className="form-row-2">
                <label>
                  Amount (₹)
                  <input
                    required
                    type="number"
                    step="0.01"
                    inputMode="decimal"
                    min="0.01"
                    value={editingTx.amount}
                    onChange={(e) =>
                      setEditingTx({ ...editingTx, amount: Number(e.target.value) || 0 })
                    }
                  />
                </label>
                <label>
                  Reason
                  <input
                    required
                    value={editingTx.reason}
                    onChange={(e) => setEditingTx({ ...editingTx, reason: e.target.value })}
                  />
                </label>
              </div>
              <div className="form-row-2">
                <label>
                  Date
                  <input
                    type="date"
                    value={editingTx.date}
                    onChange={(e) => setEditingTx({ ...editingTx, date: e.target.value })}
                  />
                </label>
                <label>
                  Due Date (Optional)
                  <input
                    type="date"
                    value={editingTx.dueDate || ''}
                    onChange={(e) => setEditingTx({ ...editingTx, dueDate: e.target.value })}
                  />
                </label>
              </div>
              <div className="modal-actions">
                <button type="button" className="btn-ghost" onClick={() => setEditingTx(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  Update Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
