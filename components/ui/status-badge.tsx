import { cn } from "@/lib/utils";
import { getWorkOrderStatusMeta, type WorkOrderStatus } from "@/lib/work-order-statuses";

export type { WorkOrderStatus };

type StatusBadgeProps = {
  status: WorkOrderStatus | string;
  className?: string;
};

export function StatusBadge({ status, className }: StatusBadgeProps) {
  const config = getWorkOrderStatusMeta(status);

  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2 py-1 text-xs font-medium",
        config.badgeClass,
        className
      )}
    >
      {config.timelineLabel}
    </span>
  );
}
