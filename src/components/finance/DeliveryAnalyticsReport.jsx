import React, { useMemo, useState } from 'react';
import { useCurrency } from '../../hooks/useCurrency';
import { useApp } from '../../contexts/AppContext';
import { getItemDate } from './DateFilterBar';
import { downloadCSV } from '../../utils/exportCsv';
import {
  MapPin, Calendar, DollarSign, Clock, Truck, Download, TrendingUp, Search, Timer
} from 'lucide-react';

/**
 * Parse "HH:MM" into minutes from midnight, returning null if invalid.
 */
function parseTimeMinutes(timeStr) {
  if (!timeStr || typeof timeStr !== 'string') return null;
  const parts = timeStr.trim().split(':');
  if (parts.length < 2) return null;
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (isNaN(h) || isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

/**
 * Compute trip duration in minutes between pickupTime and returnTime.
 */
export function getDeliveryDurationMins(delivery) {
  const start = parseTimeMinutes(delivery?.pickupTime);
  const end = parseTimeMinutes(delivery?.returnTime);
  if (start === null || end === null) return null;
  let diff = end - start;
  if (diff < 0) diff += 24 * 60; // handle crossing midnight
  return diff;
}

export function formatDuration(mins) {
  if (mins == null || isNaN(mins)) return '—';
  const rounded = Math.round(mins);
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export default function DeliveryAnalyticsReport({ deliveries = [], periodLabel = '' }) {
  const { format } = useCurrency();
  const { exchangeRate } = useApp();
  const rate = exchangeRate || 197;
  const [searchQuery, setSearchQuery] = useState('');

  const analytics = useMemo(() => {
    let totalDeliveryFeesUsd = 0;
    let totalDeliveryFeesLrd = 0;
    let totalProductSalesUsd = 0;
    let totalDurationMins = 0;
    let timedCount = 0;
    let paidCount = 0;

    const placesMap = new Map();
    const datesMap = new Map();

    const enriched = deliveries.map(d => {
      const feeUsd = Number(d.charge) || 0;
      const feeLrd = d.feeLrd != null ? Number(d.feeLrd) : Math.round(feeUsd * rate);
      const prodUsd = Number(d.productCost) || 0;
      const totalGeneratedUsd = feeUsd + prodUsd;
      const durationMins = getDeliveryDurationMins(d);
      const dateObj = getItemDate(d);
      const isPaid = d.paymentStatus === 'Paid' || d.paymentStatus === 'Completed' || d.cashConfirmed;

      if (isPaid) paidCount++;
      totalDeliveryFeesUsd += feeUsd;
      totalDeliveryFeesLrd += feeLrd;
      totalProductSalesUsd += prodUsd;

      if (durationMins !== null) {
        totalDurationMins += durationMins;
        timedCount++;
      }

      // 1. Group by Frequent Place (case-insensitive normalization)
      const rawPlace = (d.destination || 'Unspecified').trim() || 'Unspecified';
      const placeKey = rawPlace.toLowerCase();
      if (!placesMap.has(placeKey)) {
        placesMap.set(placeKey, {
          name: rawPlace,
          count: 0,
          feesUsd: 0,
          feesLrd: 0,
          productsUsd: 0,
          totalMins: 0,
          timedTrips: 0,
        });
      }
      const pEntry = placesMap.get(placeKey);
      pEntry.count += 1;
      pEntry.feesUsd += feeUsd;
      pEntry.feesLrd += feeLrd;
      pEntry.productsUsd += prodUsd;
      if (durationMins !== null) {
        pEntry.totalMins += durationMins;
        pEntry.timedTrips += 1;
      }

      // 2. Group by Date (YYYY-MM-DD key for accurate chronological sorting)
      const dateKey = dateObj
        ? `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(dateObj.getDate()).padStart(2, '0')}`
        : 'Unknown';
      const dateDisplay = dateObj
        ? dateObj.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
        : 'Unknown Date';

      if (!datesMap.has(dateKey)) {
        datesMap.set(dateKey, {
          key: dateKey,
          label: dateDisplay,
          count: 0,
          feesUsd: 0,
          productsUsd: 0,
          totalMins: 0,
          timedTrips: 0,
        });
      }
      const dEntry = datesMap.get(dateKey);
      dEntry.count += 1;
      dEntry.feesUsd += feeUsd;
      dEntry.productsUsd += prodUsd;
      if (durationMins !== null) {
        dEntry.totalMins += durationMins;
        dEntry.timedTrips += 1;
      }

      return {
        ...d,
        feeUsd,
        feeLrd,
        prodUsd,
        totalGeneratedUsd,
        durationMins,
        dateObj,
        dateDisplay,
      };
    });

    const frequentPlaces = Array.from(placesMap.values())
      .map(p => ({
        ...p,
        avgMins: p.timedTrips > 0 ? p.totalMins / p.timedTrips : null,
      }))
      .sort((a, b) => b.count - a.count || b.feesUsd - a.feesUsd);

    const byDate = Array.from(datesMap.values())
      .map(d => ({
        ...d,
        avgMins: d.timedTrips > 0 ? d.totalMins / d.timedTrips : null,
      }))
      .sort((a, b) => b.key.localeCompare(a.key));

    const avgDurationMins = timedCount > 0 ? totalDurationMins / timedCount : null;
    const totalCommissionLrd = Math.round(totalDeliveryFeesLrd * 0.20);

    return {
      enriched,
      totalCount: deliveries.length,
      paidCount,
      totalDeliveryFeesUsd,
      totalDeliveryFeesLrd,
      totalProductSalesUsd,
      totalCombinedUsd: totalDeliveryFeesUsd + totalProductSalesUsd,
      totalDurationMins,
      avgDurationMins,
      timedCount,
      totalCommissionLrd,
      frequentPlaces,
      byDate,
    };
  }, [deliveries, rate]);

  const filteredTrips = useMemo(() => {
    if (!searchQuery.trim()) return analytics.enriched;
    const q = searchQuery.toLowerCase();
    return analytics.enriched.filter(d =>
      (d.destination || '').toLowerCase().includes(q) ||
      (d.customer || '').toLowerCase().includes(q) ||
      (d.riderId || '').toLowerCase().includes(q) ||
      (d.dateDisplay || '').toLowerCase().includes(q)
    );
  }, [analytics.enriched, searchQuery]);

  const handleExportReport = () => {
    const rows = analytics.enriched.map(d => ({
      date: d.dateDisplay,
      customer: d.customer || '',
      place: d.destination || '',
      rider: d.riderId || '',
      depart: d.pickupTime || '',
      returnTime: d.returnTime || '',
      timeSpent: formatDuration(d.durationMins),
      deliveryFeeUsd: d.feeUsd.toFixed(2),
      deliveryFeeLrd: Math.round(d.feeLrd),
      productValueUsd: d.prodUsd.toFixed(2),
      totalGeneratedUsd: d.totalGeneratedUsd.toFixed(2),
      status: d.paymentStatus || '',
    }));

    downloadCSV(`jam_delivery_report_${new Date().toISOString().slice(0, 10)}.csv`, rows, {
      date: 'Date',
      customer: 'Customer',
      place: 'Destination / Place',
      rider: 'Rider',
      depart: 'Depart Time',
      returnTime: 'Return Time',
      timeSpent: 'Time Spent',
      deliveryFeeUsd: 'Delivery Fee ($)',
      deliveryFeeLrd: 'Delivery Fee (LRD)',
      productValueUsd: 'Product Value ($)',
      totalGeneratedUsd: 'Total Money Generated ($)',
      status: 'Status',
    });
  };

  const maxPlaceCount = analytics.frequentPlaces[0]?.count || 1;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-stone-900 flex items-center gap-2">
            <Truck className="w-4 h-4 text-[#9a4536]" />
            <span>Delivery Analytics Report</span>
          </h3>
          {periodLabel && <p className="text-xs text-stone-500">{periodLabel}</p>}
        </div>

        <button
          type="button"
          onClick={handleExportReport}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-stone-100 border border-stone-200 rounded-xl text-xs font-bold text-stone-800 shadow-2xs"
        >
          <Download className="w-3.5 h-3.5 text-[#9a4536]" />
          <span>Export Report (CSV)</span>
        </button>
      </div>

      {/* 1. Top KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-stone-200 rounded-2xl p-3.5 shadow-2xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-stone-500 flex items-center gap-1">
            <Truck className="w-3.5 h-3.5 text-[#9a4536]" /> Deliveries
          </span>
          <p className="text-2xl font-extrabold text-stone-900 mt-1">{analytics.totalCount}</p>
          <p className="text-xs text-emerald-700 font-semibold mt-0.5">{analytics.paidCount} paid / confirmed</p>
        </div>

        <div className="bg-white border border-stone-200 rounded-2xl p-3.5 shadow-2xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-stone-500 flex items-center gap-1">
            <DollarSign className="w-3.5 h-3.5 text-emerald-600" /> Delivery Fees
          </span>
          <p className="text-2xl font-extrabold text-emerald-800 mt-1">{format(analytics.totalDeliveryFeesUsd)}</p>
          <p className="text-xs text-stone-600 font-semibold mt-0.5">
            {Math.round(analytics.totalDeliveryFeesLrd).toLocaleString()} LRD · 20% Comm: {analytics.totalCommissionLrd.toLocaleString()} LRD
          </p>
        </div>

        <div className="bg-white border border-stone-200 rounded-2xl p-3.5 shadow-2xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-stone-500 flex items-center gap-1">
            <TrendingUp className="w-3.5 h-3.5 text-blue-600" /> Total Generated
          </span>
          <p className="text-2xl font-extrabold text-stone-900 mt-1">{format(analytics.totalCombinedUsd)}</p>
          <p className="text-xs text-stone-600 font-semibold mt-0.5">
            Products: {format(analytics.totalProductSalesUsd)}
          </p>
        </div>

        <div className="bg-white border border-stone-200 rounded-2xl p-3.5 shadow-2xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-stone-500 flex items-center gap-1">
            <Timer className="w-3.5 h-3.5 text-amber-600" /> Time Spent
          </span>
          <p className="text-2xl font-extrabold text-amber-800 mt-1">
            {formatDuration(analytics.avgDurationMins)} <span className="text-xs font-bold text-stone-500">/ trip</span>
          </p>
          <p className="text-xs text-stone-600 font-semibold mt-0.5">
            Total on road: {formatDuration(analytics.totalDurationMins)} ({analytics.timedCount} timed)
          </p>
        </div>
      </div>

      {/* 2. Frequent Places & Daily Dates Side-by-Side */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Frequent Places */}
        <div className="bg-white border border-stone-200 rounded-2xl p-4 shadow-2xs space-y-3">
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-stone-700 flex items-center gap-1.5">
            <MapPin className="w-4 h-4 text-[#9a4536]" />
            <span>Frequent Delivery Places ({analytics.frequentPlaces.length})</span>
          </h4>

          {analytics.frequentPlaces.length === 0 ? (
            <p className="text-xs text-stone-500 py-6 text-center">No deliveries in this period.</p>
          ) : (
            <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
              {analytics.frequentPlaces.map((place, idx) => {
                const barWidth = Math.max(8, Math.round((place.count / maxPlaceCount) * 100));
                return (
                  <div key={place.name} className="bg-stone-50 border border-stone-200 rounded-xl p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-5 h-5 rounded-full bg-[#efaa9b]/40 text-[#45150b] text-[11px] font-extrabold flex items-center justify-center flex-shrink-0">
                          {idx + 1}
                        </span>
                        <span className="font-bold text-stone-900 text-sm truncate">{place.name}</span>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-[#45150b] text-white keep-white-text text-[11px] font-bold flex-shrink-0">
                        {place.count} {place.count === 1 ? 'trip' : 'trips'}
                      </span>
                    </div>

                    <div className="w-full h-1.5 bg-stone-200 rounded-full overflow-hidden">
                      <div className="h-full bg-[#df9487] rounded-full" style={{ width: `${barWidth}%` }} />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600 pt-0.5">
                      <span>Fees: <strong className="text-emerald-800">{format(place.feesUsd)}</strong> ({Math.round(place.feesLrd).toLocaleString()} LRD)</span>
                      <span>Sales: <strong className="text-stone-900">{format(place.productsUsd)}</strong></span>
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3 text-amber-600" />
                        Avg: <strong className="text-amber-800">{formatDuration(place.avgMins)}</strong>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* By Date Breakdown */}
        <div className="bg-white border border-stone-200 rounded-2xl p-4 shadow-2xs space-y-3">
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-stone-700 flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-[#9a4536]" />
            <span>Deliveries by Date ({analytics.byDate.length} days)</span>
          </h4>

          {analytics.byDate.length === 0 ? (
            <p className="text-xs text-stone-500 py-6 text-center">No deliveries in this period.</p>
          ) : (
            <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
              {analytics.byDate.map(day => (
                <div key={day.key} className="bg-stone-50 border border-stone-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-bold text-stone-900">{day.label}</p>
                    <p className="text-stone-600 mt-0.5">
                      <strong>{day.count}</strong> {day.count === 1 ? 'delivery' : 'deliveries'} · Total time: <strong className="text-amber-800">{formatDuration(day.totalMins)}</strong> (avg {formatDuration(day.avgMins)})
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-extrabold text-emerald-800 text-sm">{format(day.feesUsd + day.productsUsd)}</p>
                    <p className="text-[11px] text-stone-500">Fees: {format(day.feesUsd)} · Goods: {format(day.productsUsd)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 3. Detailed Trip Log (Date, Place, Time Spent, Money) */}
      <div className="bg-white border border-stone-200 rounded-2xl p-4 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-stone-700">
            Delivery Trip Log ({filteredTrips.length})
          </h4>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Filter place, customer, rider..."
              className="w-full bg-white border border-stone-300 rounded-xl pl-8 pr-3 py-1.5 text-xs text-stone-900"
            />
          </div>
        </div>

        <div className="overflow-x-auto border border-stone-200 rounded-xl">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-stone-200">
                <th className="px-3 py-2.5">Date</th>
                <th className="px-3 py-2.5">Place / Customer</th>
                <th className="px-3 py-2.5">Rider</th>
                <th className="px-3 py-2.5 text-center">Depart → Return</th>
                <th className="px-3 py-2.5 text-center">Time Spent</th>
                <th className="px-3 py-2.5 text-right">Fee</th>
                <th className="px-3 py-2.5 text-right">Products</th>
                <th className="px-3 py-2.5 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200">
              {filteredTrips.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-stone-500">No matching deliveries.</td>
                </tr>
              ) : (
                filteredTrips.map(d => (
                  <tr key={d.id} className="hover:bg-stone-50">
                    <td className="px-3 py-2 whitespace-nowrap text-stone-600">{d.dateDisplay}</td>
                    <td className="px-3 py-2">
                      <p className="font-bold text-stone-900">{d.destination || '—'}</p>
                      <p className="text-[11px] text-stone-500">{d.customer || ''}</p>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap font-semibold text-stone-700">{d.riderId || '—'}</td>
                    <td className="px-3 py-2 whitespace-nowrap text-center font-mono text-stone-600">
                      {d.pickupTime || '—'} → {d.returnTime || '—'}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-center">
                      <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 font-bold">
                        {formatDuration(d.durationMins)}
                      </span>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-right font-semibold text-emerald-800">{format(d.feeUsd)}</td>
                    <td className="px-3 py-2 whitespace-nowrap text-right text-stone-700">{format(d.prodUsd)}</td>
                    <td className="px-3 py-2 whitespace-nowrap text-right font-extrabold text-stone-900">{format(d.totalGeneratedUsd)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
