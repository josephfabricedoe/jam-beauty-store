import React from 'react';
import { useApp } from '../../contexts/AppContext';
import { DollarSign } from 'lucide-react';

export default function CurrencyToggle() {
  const { currency, toggleCurrency, exchangeRate } = useApp();
  return (
    <button
      onClick={toggleCurrency}
      title={`1 USD = ${exchangeRate} LRD`}
      className="flex items-center gap-1 px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-xl text-xs font-bold text-amber-800 transition-colors flex-shrink-0"
    >
      <DollarSign className="w-3.5 h-3.5 text-amber-700" />
      <span>{currency}</span>
      <span className="text-amber-600/70 hidden sm:inline">/ {currency === 'USD' ? 'LRD' : 'USD'}</span>
    </button>
  );
}
