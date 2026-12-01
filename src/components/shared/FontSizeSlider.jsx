import React from 'react';
import { useApp } from '../../contexts/AppContext';
import { Type } from 'lucide-react';

export default function FontSizeSlider({ compact = false }) {
  const { fontSizePx, setFontSizePx } = useApp();
  const pct = Math.round((fontSizePx / 16) * 100);

  return (
    <div className={`bg-stone-50 border border-stone-200 rounded-xl ${compact ? 'p-2.5' : 'p-3.5'} space-y-2`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-stone-700 flex items-center gap-1.5">
          <Type className="w-3.5 h-3.5 text-[#9a4536]" />
          <span>Text Size</span>
        </span>
        <span className="text-xs font-bold text-[#45150b] bg-[#efaa9b]/35 px-2 py-0.5 rounded-full">
          {pct}%
        </span>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setFontSizePx(fontSizePx - 1)}
          disabled={fontSizePx <= 15}
          className="w-7 h-7 rounded-lg bg-white border border-stone-300 text-stone-800 font-bold text-xs flex items-center justify-center hover:bg-stone-100 disabled:opacity-40 flex-shrink-0"
          aria-label="Decrease text size"
        >
          A-
        </button>

        <input
          type="range"
          min={15}
          max={22}
          step={1}
          value={fontSizePx}
          onChange={e => setFontSizePx(Number(e.target.value))}
          className="flex-1 accent-[#9a4536] cursor-pointer h-2"
          aria-label="Text size slider"
        />

        <button
          type="button"
          onClick={() => setFontSizePx(fontSizePx + 1)}
          disabled={fontSizePx >= 22}
          className="w-7 h-7 rounded-lg bg-white border border-stone-300 text-stone-800 font-bold text-sm flex items-center justify-center hover:bg-stone-100 disabled:opacity-40 flex-shrink-0"
          aria-label="Increase text size"
        >
          A+
        </button>
      </div>
    </div>
  );
}
