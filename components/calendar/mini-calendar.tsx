"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

type MiniCalendarProps = {
  selectedDate: Date;
  onSelectDate: (date: Date) => void;
  dayIndicators?: Map<string, string[]>;
};

const miniDayHeaders = ["Po", "Út", "St", "Čt", "Pá", "So", "Ne"];
const miniMonthFormatter = new Intl.DateTimeFormat("cs-CZ", {
  month: "long",
  year: "numeric",
});

function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function addDays(date: Date, days: number) {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

function startOfWeekMonday(date: Date) {
  const copy = new Date(date);
  const day = copy.getDay();
  const mondayOffset = day === 0 ? 6 : day - 1;
  copy.setDate(copy.getDate() - mondayOffset);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function isSameDay(left: Date, right: Date) {
  return (
    left.getDate() === right.getDate() &&
    left.getMonth() === right.getMonth() &&
    left.getFullYear() === right.getFullYear()
  );
}

function isSameMonth(left: Date, right: Date) {
  return left.getMonth() === right.getMonth() && left.getFullYear() === right.getFullYear();
}

function toDayKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function MiniCalendar({
  selectedDate,
  onSelectDate,
  dayIndicators = new Map<string, string[]>(),
}: MiniCalendarProps) {
  const [visibleMonth, setVisibleMonth] = useState(() => startOfMonth(selectedDate));

  useEffect(() => {
    setVisibleMonth(startOfMonth(selectedDate));
  }, [selectedDate]);

  const days = useMemo(() => {
    const firstMonthDay = startOfMonth(visibleMonth);
    const gridStart = startOfWeekMonday(firstMonthDay);
    return Array.from({ length: 42 }, (_, index) => addDays(gridStart, index));
  }, [visibleMonth]);

  return (
    <div className="w-72">
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          className="flex h-7 w-7 items-center justify-center rounded-md border border-gray-200 text-ink-secondary hover:border-gray-300 hover:text-gray-700"
          onClick={() =>
            setVisibleMonth((prev) => startOfMonth(new Date(prev.getFullYear(), prev.getMonth() - 1, 1)))
          }
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <p className="text-sm font-semibold capitalize text-gray-900">{miniMonthFormatter.format(visibleMonth)}</p>
        <button
          type="button"
          className="flex h-7 w-7 items-center justify-center rounded-md border border-gray-200 text-ink-secondary hover:border-gray-300 hover:text-gray-700"
          onClick={() =>
            setVisibleMonth((prev) => startOfMonth(new Date(prev.getFullYear(), prev.getMonth() + 1, 1)))
          }
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1.5">
        {miniDayHeaders.map((day) => (
          <span
            key={day}
            className="flex h-7 w-full items-center justify-center text-center text-[11px] font-medium text-ink-tertiary"
          >
            {day}
          </span>
        ))}
      </div>

      <div className="mt-1.5 grid grid-cols-7 gap-1.5">
        {days.map((day) => {
          const isSelected = isSameDay(day, selectedDate);
          const isToday = isSameDay(day, new Date());
          const inVisibleMonth = isSameMonth(day, visibleMonth);
          const indicators = (dayIndicators.get(toDayKey(day)) ?? []).slice(0, 3);
          return (
            <button
              key={day.toISOString()}
              type="button"
              onClick={() => onSelectDate(day)}
              className={`flex h-12 w-full flex-col items-center justify-center gap-0.5 rounded-lg text-sm font-medium transition-colors ${
                isSelected
                  ? "bg-brand-50 text-brand-700"
                  : inVisibleMonth
                    ? "bg-gray-50 text-gray-700 hover:bg-gray-100"
                    : "bg-gray-50/60 text-ink-tertiary hover:bg-gray-100"
              } ${isSelected ? "border border-brand-200" : isToday ? "border border-brand-200" : "border border-transparent"}`}
            >
              <span>{day.getDate()}</span>
              {indicators.length > 0 ? (
                <span className="mt-0.5 flex items-center justify-center gap-0.5">
                  {indicators.map((colorClass, index) => (
                    <span
                      key={`${toDayKey(day)}-dot-${index}`}
                      className={`h-1.5 w-1.5 rounded-full ${colorClass}`}
                    />
                  ))}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
