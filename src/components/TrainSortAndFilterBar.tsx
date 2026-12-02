import React from 'react';
import { ArrowUpDown, RotateCcw } from 'lucide-react';
import {
  TIME_SLOTS,
  SORT_OPTIONS,
  TimeSlotId,
  TimeSlotTarget,
  SortOptionId,
  calculateSlotCounts
} from '../utils/trainFilterUtils';
import { TrainSchedule } from '../types';

interface TrainSortAndFilterBarProps {
  trains: TrainSchedule[];
  selectedSlots: TimeSlotId[];
  onToggleSlot: (slot: TimeSlotId) => void;
  onSelectAllSlots: () => void;
  slotTarget: TimeSlotTarget;
  onChangeSlotTarget: (target: TimeSlotTarget) => void;
  sortBy: SortOptionId;
  onChangeSortBy: (sort: SortOptionId) => void;
  totalFilteredCount?: number;
}

const COMPACT_SLOT_LABELS: Record<TimeSlotId, { label: string; shortHours: string }> = {
  early_morning: { label: 'Early', shortHours: '12am–6am' },
  morning: { label: 'Morning', shortHours: '6am–12pm' },
  afternoon: { label: 'Afternoon', shortHours: '12pm–6pm' },
  night: { label: 'Night', shortHours: '6pm–12am' }
};

const COMPACT_SORT_LABELS: Record<SortOptionId, string> = {
  departure_asc: 'Departure: Earliest',
  departure_desc: 'Departure: Latest',
  arrival_asc: 'Arrival: Earliest',
  arrival_desc: 'Arrival: Latest',
  duration_asc: 'Fastest First',
  train_number_asc: 'Train Number'
};

export const TrainSortAndFilterBar: React.FC<TrainSortAndFilterBarProps> = ({
  trains,
  selectedSlots,
  onToggleSlot,
  onSelectAllSlots,
  slotTarget,
  onChangeSlotTarget,
  sortBy,
  onChangeSortBy
}) => {
  const slotCounts = calculateSlotCounts(trains, slotTarget);
  const isFiltered = selectedSlots.length > 0;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shadow-sm transition-colors">
      {/* Left: Compact Departure/Arrival Switch + Single-Line Time Filters */}
      <div className="flex flex-wrap items-center gap-1.5">
        <div
          className="inline-flex bg-slate-100 dark:bg-slate-950 p-0.5 rounded-lg border border-slate-200 dark:border-slate-800 mr-1"
          role="group"
          aria-label="Filter by departure or arrival time"
        >
          <button
            type="button"
            onClick={() => onChangeSlotTarget('departure')}
            className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              slotTarget === 'departure'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Dep
          </button>
          <button
            type="button"
            onClick={() => onChangeSlotTarget('arrival')}
            className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              slotTarget === 'arrival'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Arr
          </button>
        </div>

        <button
          type="button"
          onClick={onSelectAllSlots}
          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
            !isFiltered
              ? 'bg-blue-50 dark:bg-blue-600/20 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/40'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white border border-transparent'
          }`}
        >
          All ({trains.length})
        </button>

        {TIME_SLOTS.map((slot) => {
          const isSelected = selectedSlots.includes(slot.id);
          const count = slotCounts[slot.id];
          const meta = COMPACT_SLOT_LABELS[slot.id];

          return (
            <button
              key={slot.id}
              type="button"
              onClick={() => onToggleSlot(slot.id)}
              title={`${slot.label} (${meta.shortHours})`}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                isSelected
                  ? 'bg-blue-600 text-white border border-blue-600 shadow-xs'
                  : count > 0
                  ? 'bg-slate-50 dark:bg-slate-950/70 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  : 'text-slate-400 dark:text-slate-600 border border-transparent opacity-60 cursor-pointer'
              }`}
            >
              {meta.label} <span className="opacity-75">({count})</span>
            </button>
          );
        })}

        {isFiltered && (
          <button
            type="button"
            onClick={onSelectAllSlots}
            className="px-2 py-1 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 inline-flex items-center space-x-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset</span>
          </button>
        )}
      </div>

      {/* Right: Clean Compact Sort Select */}
      <div className="flex items-center space-x-1.5 w-full sm:w-auto">
        <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        <select
          aria-label="Sort trains"
          value={sortBy}
          onChange={(e) => onChangeSortBy(e.target.value as SortOptionId)}
          className="flex-1 sm:flex-initial bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 font-semibold text-xs rounded-xl px-2.5 py-1.5 focus:border-blue-500 focus:outline-none cursor-pointer"
        >
          {SORT_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {COMPACT_SORT_LABELS[opt.id] || opt.shortLabel}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
};
