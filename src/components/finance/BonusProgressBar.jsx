import React from 'react';
import { Trophy, Sparkles, CheckCircle2 } from 'lucide-react';
import { getOperationalCycleRange, getItemDate } from './DateFilterBar';

const BONUS_TARGET_USD = 10000;
const ELIGIBLE_STAFF = [
  'Abraham Vaye',
  'Diamond Won',
  'Dube Doe',
  'Digital Sales & B2B Growth Executive',
];

export default function BonusProgressBar({ allSales = [], allDeliveries = [] }) {
  const { start, end } = getOperationalCycleRange(new Date());
  const fmt = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  // Combined JAM Beauty Store + JAM Packaging Pro verified gross sales in current 26th-25th cycle
  const cycleSales = allSales.filter(s => {
    const d = getItemDate(s);
    return d && d >= start && d <= end && !s.isDebtPayment;
  });

  const cycleDeliveries = allDeliveries.filter(del => {
    const d = getItemDate(del);
    const verified = del.paymentStatus === 'Paid' || del.paymentStatus === 'Completed' || del.cashConfirmed;
    return d && d >= start && d <= end && verified;
  });

  const grossSalesUsd =
    cycleSales.reduce((sum, s) => sum + (Number(s.total) || 0), 0) +
    cycleDeliveries.reduce((sum, d) => sum + (Number(d.charge) || 0), 0);

  const pct = Math.min(100, Math.round((grossSalesUsd / BONUS_TARGET_USD) * 100));
  const unlocked = grossSalesUsd >= BONUS_TARGET_USD;
  const bonusPoolUsd = Number((grossSalesUsd * 0.01).toFixed(2));
  const perStaffShareUsd = Number((bonusPoolUsd / ELIGIBLE_STAFF.length).toFixed(2));

  return (
    <div className={`rounded-2xl border p-4 shadow-2xs space-y-3 ${
      unlocked
        ? 'bg-emerald-50 border-emerald-300'
        : 'bg-white border-stone-200'
    }`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${
            unlocked ? 'bg-emerald-600 text-white' : 'bg-[#efaa9b]/30 text-[#9a4536]'
          }`}>
            <Trophy className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-stone-900">
              $10,000 Sales Bonus Tracker ({fmt(start)} – {fmt(end)})
            </h3>
            <p className="text-xs text-stone-600 font-semibold">
              ${grossSalesUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / $10,000.00 USD
            </p>
          </div>
        </div>

        <span className={`px-2.5 py-1 rounded-full text-xs font-extrabold ${
          unlocked
            ? 'bg-emerald-600 text-white'
            : 'bg-stone-100 text-stone-800 border border-stone-200'
        }`}>
          {unlocked ? '🎉 Bonus Unlocked!' : `${pct}%`}
        </span>
      </div>

      {/* Progress Bar */}
      <div className="w-full h-3 bg-stone-200 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${
            unlocked
              ? 'bg-gradient-to-r from-emerald-500 to-teal-500'
              : 'bg-gradient-to-r from-[#df9487] to-[#9a4536]'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>

      {/* 1% Bonus Pool Breakdown (Displayed once $10,000 target is reached) */}
      {unlocked && (
        <div className="pt-2 border-t border-emerald-200 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-emerald-900">
            <span className="flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-emerald-700" />
              1% Bonus Pool: ${bonusPoolUsd.toFixed(2)} USD
            </span>
            <span>25% Each (${perStaffShareUsd.toFixed(2)})</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {ELIGIBLE_STAFF.map(staff => (
              <div key={staff} className="flex items-center justify-between bg-white border border-emerald-200 rounded-xl px-3 py-1.5 text-xs">
                <span className="font-semibold text-stone-800 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                  <span>{staff}</span>
                </span>
                <span className="font-extrabold text-emerald-800">${perStaffShareUsd.toFixed(2)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
