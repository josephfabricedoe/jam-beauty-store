import React, { useState, useEffect } from 'react';
import { collection, addDoc, onSnapshot, query, orderBy, limit, serverTimestamp } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { useApp } from '../../contexts/AppContext';
import { useAuth } from '../../hooks/useAuth';
import Modal from '../shared/Modal';
import { getItemDate } from './DateFilterBar';
import {
  Clock, AlertTriangle, CheckCircle2, Landmark, Wallet, Smartphone, Banknote
} from 'lucide-react';

export default function DailyCloseModal({ isOpen, onClose, allSales = [], allExpenses = [], allDeliveries = [] }) {
  const { exchangeRate } = useApp();
  const { userProfile } = useAuth();
  const rate = exchangeRate || 197;

  const [tab, setTab] = useState('close'); // 'close' | 'history'
  const [lrdCashCollected, setLrdCashCollected] = useState('');
  const [bankDepositAmount, setBankDepositAmount] = useState('');
  const [bankDepositRef, setBankDepositRef] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [history, setHistory] = useState([]);

  useEffect(() => {
    if (!isOpen) return;
    const q = query(collection(db, 'dailyCloses'), orderBy('timestamp', 'desc'), limit(20));
    return onSnapshot(q, snap => {
      setHistory(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    }, () => {});
  }, [isOpen]);

  // Filter today's records
  const todayStr = new Date().toDateString();
  const isToday = (item) => {
    const d = getItemDate(item);
    return d && d.toDateString() === todayStr;
  };

  const todaySales = allSales.filter(isToday);
  const todayExpenses = allExpenses.filter(isToday);
  const todayDeliveries = allDeliveries.filter(d => isToday(d) && (d.paymentStatus === 'Paid' || d.paymentStatus === 'Completed' || d.cashConfirmed));

  // Auto-totals by payment method
  const cashSalesUsd = todaySales
    .filter(s => (s.paymentMethod || 'Cash').toLowerCase() === 'cash')
    .reduce((sum, s) => sum + (Number(s.amountPaid ?? s.total) || 0), 0);

  const cashDeliveriesUsd = todayDeliveries
    .filter(d => (d.paymentStatus || '').toLowerCase() !== 'momo')
    .reduce((sum, d) => sum + (Number(d.charge) || 0), 0);

  const momoCollectedUsd = todaySales
    .filter(s => {
      const m = (s.paymentMethod || '').toLowerCase();
      return m.includes('momo') || m.includes('orange') || m.includes('lonestar') || m.includes('mobile');
    })
    .reduce((sum, s) => sum + (Number(s.amountPaid ?? s.total) || 0), 0);

  const lrdCashNum = parseFloat(lrdCashCollected) || 0;
  const lrdCashInUsd = lrdCashNum / rate;

  // Total cash collected split into USD physical cash + LRD physical cash
  const totalCashUsdGross = cashSalesUsd + cashDeliveriesUsd;
  const usdCashCollected = Math.max(0, Number((totalCashUsdGross - lrdCashInUsd).toFixed(2)));

  // Approved Petty Cash Paid Out
  const pettyCashUsd = todayExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const pettyCashLrd = Math.round(pettyCashUsd * rate);
  const pettyCashExceedsLimit = pettyCashUsd > 10 || pettyCashLrd > 2000;

  // Net Cash to Seal in Envelope
  const netCashEnvelopeUsd = Math.max(0, Number((totalCashUsdGross - pettyCashUsd).toFixed(2)));
  const netCashEnvelopeLrd = Math.round(netCashEnvelopeUsd * rate);

  const handleRecordClose = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg('');
    try {
      await addDoc(collection(db, 'dailyCloses'), {
        dateLabel: new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }),
        usdCashCollected,
        lrdCashCollected: lrdCashNum,
        momoCollectedUsd,
        pettyCashUsd,
        pettyCashLrd,
        pettyCashWarning: pettyCashExceedsLimit,
        netCashEnvelopeUsd,
        netCashEnvelopeLrd,
        bankDepositAmount: parseFloat(bankDepositAmount) || 0,
        bankDepositRef: bankDepositRef.trim(),
        notes: notes.trim(),
        recordedBy: userProfile?.displayName || userProfile?.email || 'Manager',
        exchangeRate: rate,
        timestamp: serverTimestamp(),
      });
      setSavedMsg('7:00 PM Daily Close recorded.');
      setBankDepositAmount('');
      setBankDepositRef('');
      setNotes('');
      setTimeout(() => setSavedMsg(''), 3500);
    } catch (err) {
      alert('Failed to record close: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="7:00 PM Daily Cash & MoMo Close"
      size="md"
    >
      <div className="space-y-4">
        {/* Tabs */}
        <div className="flex gap-1.5 bg-stone-100 p-1 rounded-xl border border-stone-200">
          <button
            type="button"
            onClick={() => setTab('close')}
            className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all ${
              tab === 'close' ? 'bg-[#efaa9b] text-[#45150b] shadow-2xs' : 'text-stone-600'
            }`}
          >
            Today's Close
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all ${
              tab === 'history' ? 'bg-[#efaa9b] text-[#45150b] shadow-2xs' : 'text-stone-600'
            }`}
          >
            Close & Deposit Log ({history.length})
          </button>
        </div>

        {tab === 'close' ? (
          <form onSubmit={handleRecordClose} className="space-y-3.5">
            {savedMsg && (
              <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-bold text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>{savedMsg}</span>
              </div>
            )}

            {/* Today's Auto-Calculated Totals */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="bg-stone-50 border border-stone-200 rounded-xl p-3">
                <span className="text-[11px] font-bold text-stone-500 flex items-center gap-1">
                  <Banknote className="w-3.5 h-3.5 text-emerald-600" /> USD Cash Collected
                </span>
                <p className="text-lg font-extrabold text-stone-900 mt-0.5">${usdCashCollected.toFixed(2)}</p>
              </div>

              <div className="bg-stone-50 border border-stone-200 rounded-xl p-3">
                <span className="text-[11px] font-bold text-stone-500 flex items-center gap-1">
                  <Wallet className="w-3.5 h-3.5 text-amber-600" /> LRD Cash Collected
                </span>
                <input
                  type="number"
                  min="0"
                  step="50"
                  value={lrdCashCollected}
                  onChange={e => setLrdCashCollected(e.target.value)}
                  placeholder="0 LRD"
                  className="w-full mt-1 bg-white border border-stone-300 rounded-lg px-2 py-1 text-sm font-extrabold text-stone-900"
                />
              </div>

              <div className="bg-stone-50 border border-stone-200 rounded-xl p-3">
                <span className="text-[11px] font-bold text-stone-500 flex items-center gap-1">
                  <Smartphone className="w-3.5 h-3.5 text-blue-600" /> Orange / Lonestar MoMo
                </span>
                <p className="text-lg font-extrabold text-blue-700 mt-0.5">${momoCollectedUsd.toFixed(2)}</p>
              </div>

              <div className={`border rounded-xl p-3 ${pettyCashExceedsLimit ? 'bg-red-50 border-red-300' : 'bg-stone-50 border-stone-200'}`}>
                <span className={`text-[11px] font-bold flex items-center gap-1 ${pettyCashExceedsLimit ? 'text-red-700' : 'text-stone-500'}`}>
                  Petty Cash Paid Out
                </span>
                <p className={`text-lg font-extrabold mt-0.5 ${pettyCashExceedsLimit ? 'text-red-700' : 'text-stone-900'}`}>
                  ${pettyCashUsd.toFixed(2)}
                </p>
                <span className="text-[11px] text-stone-500">{pettyCashLrd.toLocaleString()} LRD</span>
              </div>
            </div>

            {/* Petty Cash Limit Warning */}
            {pettyCashExceedsLimit && (
              <div className="p-3 bg-red-50 border border-red-300 rounded-xl flex items-center gap-2 text-xs font-bold text-red-800">
                <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0" />
                <span>Warning: Daily petty cash exceeds the 2,000 LRD / $10 USD limit!</span>
              </div>
            )}

            {/* Net Cash to Seal in Envelope */}
            <div className="bg-emerald-50 border-2 border-emerald-300 rounded-2xl p-3.5 flex items-center justify-between">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-800 block">
                  Net Cash to Seal in Envelope
                </span>
                <span className="text-xs text-emerald-700">
                  ≈ {netCashEnvelopeLrd.toLocaleString()} LRD
                </span>
              </div>
              <span className="text-2xl font-black text-emerald-900">
                ${netCashEnvelopeUsd.toFixed(2)}
              </span>
            </div>

            {/* Weekly Bank Deposit Log */}
            <div className="bg-stone-50 border border-stone-200 rounded-xl p-3 space-y-2">
              <h4 className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
                <Landmark className="w-3.5 h-3.5 text-[#9a4536]" />
                <span>Bank Deposit (Optional — Weekly Deposit)</span>
              </h4>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={bankDepositAmount}
                  onChange={e => setBankDepositAmount(e.target.value)}
                  placeholder="Deposited ($)"
                  className="bg-white border border-stone-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-stone-900"
                />
                <input
                  type="text"
                  value={bankDepositRef}
                  onChange={e => setBankDepositRef(e.target.value)}
                  placeholder="Bank / Slip Ref #"
                  className="bg-white border border-stone-300 rounded-lg px-2.5 py-1.5 text-xs text-stone-900"
                />
              </div>
              <input
                type="text"
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="Closing note (optional)"
                className="w-full bg-white border border-stone-300 rounded-lg px-2.5 py-1.5 text-xs text-stone-900"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full py-3 bg-[#45150b] hover:bg-[#340f07] text-white keep-white-text rounded-xl text-sm font-bold shadow-md flex items-center justify-center gap-2 transition-all active:scale-98 disabled:opacity-50"
            >
              <Clock className="w-4 h-4 text-[#efaa9b]" />
              <span>{saving ? 'Recording...' : 'Record 7:00 PM Close'}</span>
            </button>
          </form>
        ) : (
          <div className="space-y-2.5 max-h-[55vh] overflow-y-auto pr-1">
            {history.length === 0 ? (
              <p className="text-xs text-stone-500 text-center py-8">No daily closes recorded yet.</p>
            ) : (
              history.map(item => (
                <div key={item.id} className="bg-stone-50 border border-stone-200 rounded-xl p-3 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-stone-900">{item.dateLabel}</span>
                    <span className="font-extrabold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-lg">
                      Envelope: ${(item.netCashEnvelopeUsd || 0).toFixed(2)}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-3 text-stone-600">
                    <span>USD: <strong>${(item.usdCashCollected || 0).toFixed(2)}</strong></span>
                    <span>LRD: <strong>{(item.lrdCashCollected || 0).toLocaleString()}</strong></span>
                    <span>MoMo: <strong>${(item.momoCollectedUsd || 0).toFixed(2)}</strong></span>
                    <span>Petty: <strong>${(item.pettyCashUsd || 0).toFixed(2)}</strong></span>
                  </div>
                  {item.bankDepositAmount > 0 && (
                    <div className="text-blue-800 font-semibold bg-blue-50 border border-blue-200 rounded-lg px-2 py-1">
                      Bank Deposit: ${Number(item.bankDepositAmount).toFixed(2)} {item.bankDepositRef ? `(${item.bankDepositRef})` : ''}
                    </div>
                  )}
                  <p className="text-[11px] text-stone-400">By {item.recordedBy}</p>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
