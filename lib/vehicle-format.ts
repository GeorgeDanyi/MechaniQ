export function formatLicensePlate(value: string) {
  return value.trim().toUpperCase();
}

export function getStkStatus(dueDate: string | null) {
  if (!dueDate || !dueDate.trim()) {
    return {
      status: "missing" as const,
      label: "Nezadáno",
      className: "bg-gray-100 text-gray-700",
    };
  }

  const due = new Date(dueDate);
  if (Number.isNaN(due.getTime())) {
    return {
      status: "missing" as const,
      label: "Nezadáno",
      className: "bg-gray-100 text-gray-700",
    };
  }

  const today = new Date();
  const startOfToday = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  );
  const dueDay = new Date(due.getFullYear(), due.getMonth(), due.getDate());

  if (dueDay < startOfToday) {
    return {
      status: "expired" as const,
      label: "Propadlá",
      className: "bg-red-100 text-red-700",
    };
  }

  const daysUntilDue = Math.floor(
    (dueDay.getTime() - startOfToday.getTime()) / (1000 * 60 * 60 * 24),
  );

  if (daysUntilDue <= 30) {
    return {
      status: "expiring" as const,
      label: `Vyprší ${dueDay.getDate()}. ${dueDay.getMonth() + 1}.`,
      className: "bg-orange-100 text-orange-800",
    };
  }

  const month = String(dueDay.getMonth() + 1).padStart(2, "0");
  const year = String(dueDay.getFullYear() % 100).padStart(2, "0");
  return {
    status: "valid" as const,
    label: `Platná do ${month}/${year}`,
    className: "bg-green-100 text-green-700",
  };
}
