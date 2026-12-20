"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Clock, Pause, Play, PlusCircle, RotateCcw } from "lucide-react";
import {
  billWorkOrderTimerToLabor,
  pauseWorkOrderTimer,
  resetWorkOrderTimer,
  startWorkOrderTimer,
} from "@/app/actions/timer";
import { Button } from "@/components/ui/button";
import { toastError, toastSuccess } from "@/lib/toast";

type WorkOrderTimerProps = {
  workOrderId: string;
  initialIsRunning: boolean;
  initialStartedAt: string | null;
  initialTotalSeconds: number;
  defaultHourlyRate?: number;
  variant?: "compact" | "full";
  onBilled?: () => void;
};

function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  return [hours, minutes, seconds].map((n) => String(n).padStart(2, "0")).join(":");
}

export function WorkOrderTimer({
  workOrderId,
  initialIsRunning,
  initialStartedAt,
  initialTotalSeconds,
  defaultHourlyRate = 950,
  variant = "full",
  onBilled,
}: WorkOrderTimerProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isRunning, setIsRunning] = useState(initialIsRunning);
  const [startedAt, setStartedAt] = useState<string | null>(initialStartedAt);
  const [baseSeconds, setBaseSeconds] = useState(initialTotalSeconds);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [hourlyRate, setHourlyRate] = useState(String(defaultHourlyRate));

  useEffect(() => {
    setIsRunning(initialIsRunning);
    setStartedAt(initialStartedAt);
    setBaseSeconds(initialTotalSeconds);
  }, [initialIsRunning, initialStartedAt, initialTotalSeconds]);

  useEffect(() => {
    if (!isRunning) return;
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isRunning]);

  const liveSeconds = (() => {
    if (!isRunning || !startedAt) return baseSeconds;
    const startMs = new Date(startedAt).getTime();
    if (!Number.isFinite(startMs)) return baseSeconds;
    return baseSeconds + Math.max(0, Math.floor((nowMs - startMs) / 1000));
  })();

  const handleToggle = (event?: React.MouseEvent) => {
    event?.preventDefault();
    event?.stopPropagation();
    startTransition(async () => {
      const result = isRunning
        ? await pauseWorkOrderTimer(workOrderId)
        : await startWorkOrderTimer(workOrderId);
      if (!result.success || !result.timer) {
        toastError(result.error ?? "Stopky se nepodařilo aktualizovat.");
        return;
      }
      setIsRunning(result.timer.timer_is_running);
      setStartedAt(result.timer.timer_started_at);
      setBaseSeconds(result.timer.timer_total_seconds);
      setNowMs(Date.now());
    });
  };

  const handleReset = () => {
    startTransition(async () => {
      const result = await resetWorkOrderTimer(workOrderId);
      if (!result.success || !result.timer) {
        toastError(result.error ?? "Stopky se nepodařilo vynulovat.");
        return;
      }
      setIsRunning(false);
      setStartedAt(null);
      setBaseSeconds(0);
      toastSuccess("Stopky byly vynulovány.");
    });
  };

  const handleBillToLabor = () => {
    const parsedRate = Number(hourlyRate);
    if (!Number.isFinite(parsedRate) || parsedRate <= 0) {
      toastError("Zadejte platnou hodinovou sazbu v Kč.");
      return;
    }
    startTransition(async () => {
      const result = await billWorkOrderTimerToLabor(workOrderId, parsedRate);
      if (!result.success) {
        toastError(result.error ?? "Čas se nepodařilo převést do zakázky.");
        return;
      }
      setIsRunning(false);
      setStartedAt(null);
      setBaseSeconds(0);
      toastSuccess(
        `Přidána práce ${result.billedHours} h (${(result.billedAmount ?? 0).toLocaleString("cs-CZ")} Kč).`
      );
      onBilled?.();
      router.refresh();
    });
  };

  if (variant === "compact") {
    return (
      <button
        type="button"
        disabled={isPending}
        onClick={handleToggle}
        title={isRunning ? "Pozastavit stopky mechanika" : "Spustit stopky mechanika"}
        className={`inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-xs font-mono font-semibold transition ${
          isRunning
            ? "border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
            : "border-slate-200 bg-slate-50 text-slate-700 hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700"
        }`}
      >
        {isRunning ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
        <span>{formatDuration(liveSeconds)}</span>
      </button>
    );
  }

  const estimatedHours = liveSeconds >= 60 ? Math.max(0.25, Math.ceil((liveSeconds / 3600) * 4) / 4) : 0;
  const parsedRate = Number(hourlyRate) > 0 ? Number(hourlyRate) : defaultHourlyRate;
  const estimatedCzk = Math.round(estimatedHours * parsedRate);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg ${
              isRunning ? "bg-emerald-100 text-emerald-700" : "bg-brand-50 text-brand-600"
            }`}
          >
            <Clock className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Stopky mechanika</h3>
            <p className="text-xs text-ink-secondary">
              {isRunning ? "Měření právě běží" : "Měření skutečně odpracovaného času"}
            </p>
          </div>
        </div>

        <span
          className={`font-mono text-2xl font-bold tracking-tight ${
            isRunning ? "text-emerald-700" : "text-slate-900"
          }`}
        >
          {formatDuration(liveSeconds)}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          disabled={isPending}
          onClick={handleToggle}
          className={
            isRunning
              ? "bg-amber-600 text-white hover:bg-amber-700"
              : "bg-brand-600 text-white hover:bg-brand-700"
          }
        >
          {isRunning ? (
            <>
              <Pause className="mr-1.5 h-3.5 w-3.5" />
              Pozastavit
            </>
          ) : (
            <>
              <Play className="mr-1.5 h-3.5 w-3.5" />
              {liveSeconds > 0 ? "Pokračovat" : "Spustit stopky"}
            </>
          )}
        </Button>

        {liveSeconds > 0 ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isPending}
            onClick={handleReset}
          >
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
            Vynulovat
          </Button>
        ) : null}
      </div>

      {liveSeconds >= 60 ? (
        <div className="mt-3 flex flex-wrap items-end justify-between gap-2 border-t border-slate-100 pt-3">
          <div>
            <label htmlFor={`rate-${workOrderId}`} className="mb-1 block text-[11px] font-medium text-slate-600">
              Hodinová sazba (Kč/h)
            </label>
            <input
              id={`rate-${workOrderId}`}
              type="number"
              min="1"
              step="50"
              value={hourlyRate}
              onChange={(event) => setHourlyRate(event.target.value)}
              className="h-8 w-28 rounded-lg border border-slate-300 px-2.5 text-sm outline-none focus:border-brand-600"
            />
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isPending}
            onClick={handleBillToLabor}
            className="border-brand-200 bg-brand-50 text-brand-700 hover:bg-brand-100"
          >
            <PlusCircle className="mr-1.5 h-3.5 w-3.5" />
            Převést do práce ({estimatedHours} h · {estimatedCzk.toLocaleString("cs-CZ")} Kč)
          </Button>
        </div>
      ) : null}
    </div>
  );
}
