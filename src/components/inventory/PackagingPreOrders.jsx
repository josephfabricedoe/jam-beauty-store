import React, { useState, useEffect } from 'react';
import {
  collection, onSnapshot, addDoc, updateDoc, deleteDoc,
  doc, serverTimestamp, query, orderBy
} from 'firebase/firestore';
import { db } from '../../firebase/config';
import { useCurrency } from '../../hooks/useCurrency';
import Modal from '../shared/Modal';
import {
  Package, PlusCircle, Phone, Calendar, CheckCircle2,
  AlertCircle, DollarSign, Trash2, Lock
} from 'lucide-react';

const STATUSES = [
  'Deposit Paid',
  'Ordered',
  'Arrived at Store',
  'Balance Paid & Released',
];

const BATCHES = [
  '1st Saturday Batch',
  '3rd Saturday Batch',
];

const STATUS_BADGE = {
  'Deposit Paid':            'bg-amber-50 text-amber-800 border-amber-200',
  'Ordered':                 'bg-blue-50 text-blue-800 border-blue-200',
  'Arrived at Store':        'bg-purple-50 text-purple-800 border-purple-200',
  'Balance Paid & Released': 'bg-emerald-50 text-emerald-800 border-emerald-200',
};

const EMPTY_FORM = {
  customerName: '',
  phone: '',
  itemDescription: '',
  quantity: '1',
  totalAmount: '',
  depositPaid: '',
  targetBatch: '1st Saturday Batch',
  status: 'Deposit Paid',
};

export default function PackagingPreOrders() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [batchFilter, setBatchFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [payModalOrder, setPayModalOrder] = useState(null);
  const [payAmount, setPayAmount] = useState('');
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const { format } = useCurrency();

  useEffect(() => {
    const q = query(collection(db, 'packagingPreOrders'), orderBy('createdAt', 'desc'));
    return onSnapshot(q, (snap) => {
      setOrders(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      setLoading(false);
    }, () => setLoading(false));
  }, []);

  const totalNum = parseFloat(form.totalAmount) || 0;
  const depositNum = parseFloat(form.depositPaid) || 0;
  const balanceRemaining = Math.max(0, Number((totalNum - depositNum).toFixed(2)));

  const setF = (k, v) => setForm(prev => ({ ...prev, [k]: v }));

  const applyDepositPct = (pct) => {
    if (totalNum > 0) {
      setF('depositPaid', (totalNum * pct).toFixed(2));
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!form.customerName.trim() || !form.itemDescription.trim()) {
      setErrorMsg('Customer name and item description are required.');
      return;
    }
    if (totalNum <= 0) {
      setErrorMsg('Total order amount must be greater than 0.');
      return;
    }
    if (form.status === 'Balance Paid & Released' && balanceRemaining > 0) {
      setErrorMsg('Cannot mark as "Balance Paid & Released" while balance remaining is above $0.00.');
      return;
    }

    setSaving(true);
    try {
      await addDoc(collection(db, 'packagingPreOrders'), {
        subsidiary: 'JAM Packaging Pro',
        customerName: form.customerName.trim(),
        phone: form.phone.trim(),
        itemDescription: form.itemDescription.trim(),
        quantity: parseInt(form.quantity, 10) || 1,
        totalAmount: totalNum,
        depositPaid: depositNum,
        balanceRemaining,
        targetBatch: form.targetBatch,
        status: form.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setModalOpen(false);
      setForm(EMPTY_FORM);
    } catch (err) {
      setErrorMsg('Failed to save pre-order: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (order, nextStatus) => {
    const bal = Math.max(0, Number(((order.totalAmount || 0) - (order.depositPaid || 0)).toFixed(2)));
    if (nextStatus === 'Balance Paid & Released' && bal > 0) {
      alert(`Blocked: Balance remaining is ${format(bal)}. Record full payment before releasing.`);
      return;
    }
    try {
      await updateDoc(doc(db, 'packagingPreOrders', order.id), {
        status: nextStatus,
        balanceRemaining: bal,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      alert('Status update failed: ' + err.message);
    }
  };

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    if (!payModalOrder) return;
    const addAmt = parseFloat(payAmount) || 0;
    if (addAmt <= 0) return;

    const newDeposit = Number(((payModalOrder.depositPaid || 0) + addAmt).toFixed(2));
    const newBalance = Math.max(0, Number(((payModalOrder.totalAmount || 0) - newDeposit).toFixed(2)));

    setSaving(true);
    try {
      await updateDoc(doc(db, 'packagingPreOrders', payModalOrder.id), {
        depositPaid: newDeposit,
        balanceRemaining: newBalance,
        updatedAt: serverTimestamp(),
      });
      setPayModalOrder(null);
      setPayAmount('');
    } catch (err) {
      alert('Payment update failed: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (order) => {
    if (!window.confirm(`Delete pre-order for ${order.customerName}?`)) return;
    try {
      await deleteDoc(doc(db, 'packagingPreOrders', order.id));
    } catch (err) {
      alert('Delete failed: ' + err.message);
    }
  };

  const filtered = orders.filter(o => {
    if (batchFilter !== 'All' && o.targetBatch !== batchFilter) return false;
    if (statusFilter !== 'All' && o.status !== statusFilter) return false;
    return true;
  });

  const totalPendingBalance = orders
    .filter(o => o.status !== 'Balance Paid & Released')
    .reduce((sum, o) => sum + Math.max(0, (o.totalAmount || 0) - (o.depositPaid || 0)), 0);

  if (loading) return <div className="p-6 text-sm text-stone-500">Loading pre-orders...</div>;

  return (
    <div className="p-4 space-y-4">
      {/* Header & Summary */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-stone-900">JAM Packaging Pro — Pre-Orders</h3>
          <p className="text-xs text-stone-600 mt-0.5">
            {orders.length} orders · Outstanding Balance: <strong className="text-amber-700">{format(totalPendingBalance)}</strong>
          </p>
        </div>

        <button
          type="button"
          onClick={() => { setForm(EMPTY_FORM); setErrorMsg(''); setModalOpen(true); }}
          className="flex items-center gap-1.5 px-4 py-2 bg-[#efaa9b] hover:bg-[#df9487] text-[#45150b] rounded-xl text-xs font-bold shadow-xs transition-all active:scale-95"
        >
          <PlusCircle className="w-4 h-4" />
          <span>New Pre-Order</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 bg-stone-100 p-1 rounded-xl border border-stone-200 overflow-x-auto no-scrollbar">
          {['All', ...BATCHES].map(b => (
            <button
              key={b}
              type="button"
              onClick={() => setBatchFilter(b)}
              className={`px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition-all ${
                batchFilter === b ? 'bg-[#efaa9b] text-[#45150b] shadow-2xs' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {b}
            </button>
          ))}
        </div>

        <select
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
          className="bg-white border border-stone-300 rounded-xl px-3 py-1.5 text-xs font-semibold text-stone-800"
        >
          <option value="All">All Statuses</option>
          {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      {/* Pre-Orders List */}
      {filtered.length === 0 ? (
        <div className="py-12 text-center text-stone-500 bg-stone-50 rounded-2xl border border-stone-200">
          <Package className="w-8 h-8 mx-auto mb-2 opacity-40" />
          <p className="text-sm font-medium">No pre-orders found</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filtered.map(order => {
            const bal = Math.max(0, Number(((order.totalAmount || 0) - (order.depositPaid || 0)).toFixed(2)));
            const isCleared = bal === 0;
            const isReleased = order.status === 'Balance Paid & Released';

            return (
              <div key={order.id} className="bg-white border border-stone-200 rounded-2xl p-4 space-y-3 shadow-2xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="font-bold text-stone-900 text-sm truncate">{order.customerName}</h4>
                    {order.phone && (
                      <p className="text-xs text-stone-500 flex items-center gap-1 mt-0.5">
                        <Phone className="w-3 h-3" /> {order.phone}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${STATUS_BADGE[order.status] || 'bg-stone-100 text-stone-700 border-stone-200'}`}>
                      {order.status}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDelete(order)}
                      className="p-1 text-stone-400 hover:text-red-600 transition-colors"
                      title="Delete pre-order"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="bg-stone-50 border border-stone-200 rounded-xl p-2.5">
                  <p className="text-xs font-bold text-stone-800">{order.itemDescription}</p>
                  <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-stone-600">
                    <span>Qty: <strong>{order.quantity}</strong></span>
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-[#9a4536]" />
                      <strong>{order.targetBatch}</strong>
                    </span>
                  </div>
                </div>

                {/* Financial Breakdown */}
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="bg-stone-50 border border-stone-200 rounded-xl p-2">
                    <span className="text-[10px] uppercase font-bold text-stone-500 block">Total</span>
                    <span className="text-xs font-extrabold text-stone-900">{format(order.totalAmount || 0)}</span>
                  </div>
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-2">
                    <span className="text-[10px] uppercase font-bold text-emerald-700 block">Paid</span>
                    <span className="text-xs font-extrabold text-emerald-800">{format(order.depositPaid || 0)}</span>
                  </div>
                  <div className={`border rounded-xl p-2 ${isCleared ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-200'}`}>
                    <span className={`text-[10px] uppercase font-bold block ${isCleared ? 'text-emerald-700' : 'text-amber-700'}`}>Balance</span>
                    <span className={`text-xs font-extrabold ${isCleared ? 'text-emerald-800' : 'text-amber-800'}`}>
                      {isCleared ? 'Cleared' : format(bal)}
                    </span>
                  </div>
                </div>

                {/* Status & Balance Payment Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-200">
                  <select
                    value={order.status}
                    onChange={e => handleStatusChange(order, e.target.value)}
                    className="flex-1 min-w-[160px] bg-white border border-stone-300 rounded-xl px-2.5 py-1.5 text-xs font-bold text-stone-800"
                  >
                    {STATUSES.map(st => (
                      <option key={st} value={st} disabled={st === 'Balance Paid & Released' && !isCleared}>
                        {st === 'Balance Paid & Released' && !isCleared ? `${st} (Pay Balance First)` : st}
                      </option>
                    ))}
                  </select>

                  {!isCleared && !isReleased && (
                    <button
                      type="button"
                      onClick={() => { setPayModalOrder(order); setPayAmount(String(bal)); }}
                      className="flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-2xs"
                    >
                      <DollarSign className="w-3.5 h-3.5" />
                      <span>Pay Balance</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Pre-Order Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="New Packaging Pro Pre-Order"
        footer={
          <div className="flex gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="flex-1 py-2 bg-stone-200 hover:bg-stone-300 text-stone-800 rounded-xl text-xs font-bold">
              Cancel
            </button>
            <button type="button" onClick={handleCreate} disabled={saving} className="flex-1 py-2 bg-[#efaa9b] hover:bg-[#df9487] text-[#45150b] rounded-xl text-xs font-bold">
              {saving ? 'Saving...' : 'Save Pre-Order'}
            </button>
          </div>
        }
      >
        <form onSubmit={handleCreate} className="space-y-3">
          {errorMsg && (
            <div className="p-2.5 bg-red-50 border border-red-200 rounded-xl text-xs font-semibold text-red-700 flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Customer Name *</label>
              <input type="text" required value={form.customerName} onChange={e => setF('customerName', e.target.value)} placeholder="Customer Name" className="w-full rounded-xl px-3 py-2 text-sm border border-stone-300" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Phone</label>
              <input type="tel" value={form.phone} onChange={e => setF('phone', e.target.value)} placeholder="Phone Number" className="w-full rounded-xl px-3 py-2 text-sm border border-stone-300" />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="block text-xs font-semibold text-stone-700 mb-1">Item / Set Description *</label>
              <input type="text" required value={form.itemDescription} onChange={e => setF('itemDescription', e.target.value)} placeholder="Bottles, jars, matching caps..." className="w-full rounded-xl px-3 py-2 text-sm border border-stone-300" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Quantity *</label>
              <input type="number" min="1" required value={form.quantity} onChange={e => setF('quantity', e.target.value)} className="w-full rounded-xl px-3 py-2 text-sm border border-stone-300" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Total Order Amount ($) *</label>
              <input type="number" step="0.01" min="0" required value={form.totalAmount} onChange={e => setF('totalAmount', e.target.value)} placeholder="0.00" className="w-full rounded-xl px-3 py-2 text-sm border border-stone-300" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Deposit Paid ($)</label>
              <input type="number" step="0.01" min="0" value={form.depositPaid} onChange={e => setF('depositPaid', e.target.value)} placeholder="0.00" className="w-full rounded-xl px-3 py-2 text-sm border border-stone-300" />
            </div>
          </div>

          {/* Quick 50% / 60% / 70% Deposit Buttons + Auto Balance */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-stone-50 border border-stone-200 rounded-xl p-2.5">
            <div className="flex items-center gap-1.5">
              {[0.5, 0.6, 0.7].map(pct => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => applyDepositPct(pct)}
                  className="px-2.5 py-1 bg-white hover:bg-stone-100 border border-stone-300 rounded-lg text-xs font-bold text-stone-800"
                >
                  {Math.round(pct * 100)}%
                </button>
              ))}
            </div>
            <div className="text-xs font-bold text-stone-800">
              Balance: <span className={balanceRemaining > 0 ? 'text-amber-700' : 'text-emerald-700'}>{format(balanceRemaining)}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Target Import Batch</label>
              <select value={form.targetBatch} onChange={e => setF('targetBatch', e.target.value)} className="w-full rounded-xl px-3 py-2 text-sm border border-stone-300">
                {BATCHES.map(b => <option key={b} value={b}>{b}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Status</label>
              <select value={form.status} onChange={e => setF('status', e.target.value)} className="w-full rounded-xl px-3 py-2 text-sm border border-stone-300">
                {STATUSES.map(s => (
                  <option key={s} value={s} disabled={s === 'Balance Paid & Released' && balanceRemaining > 0}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </form>
      </Modal>

      {/* Record Balance Payment Modal */}
      <Modal
        isOpen={!!payModalOrder}
        onClose={() => setPayModalOrder(null)}
        title="Record Pre-Order Payment"
        footer={
          <div className="flex gap-2">
            <button type="button" onClick={() => setPayModalOrder(null)} className="flex-1 py-2 bg-stone-200 text-stone-800 rounded-xl text-xs font-bold">
              Cancel
            </button>
            <button type="button" onClick={handleRecordPayment} disabled={saving} className="flex-1 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold">
              {saving ? 'Saving...' : 'Confirm Payment'}
            </button>
          </div>
        }
      >
        {payModalOrder && (
          <form onSubmit={handleRecordPayment} className="space-y-3">
            <div className="bg-stone-50 border border-stone-200 rounded-xl p-3 text-xs space-y-1">
              <p className="font-bold text-stone-900">{payModalOrder.customerName}</p>
              <p className="text-stone-600">{payModalOrder.itemDescription}</p>
              <p className="text-amber-700 font-bold">
                Balance Remaining: {format(Math.max(0, (payModalOrder.totalAmount || 0) - (payModalOrder.depositPaid || 0)))}
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Payment Amount ($)</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={payAmount}
                onChange={e => setPayAmount(e.target.value)}
                className="w-full rounded-xl px-3 py-2 text-sm font-bold border border-stone-300"
              />
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
