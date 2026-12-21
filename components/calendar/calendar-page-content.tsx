"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  CalendarDays,
  Check,
  ClipboardPlus,
  Inbox,
  Plus,
  X,
} from "lucide-react";
import {
  convertBookingRequestToWorkOrder,
  createAppointment,
  deleteAppointment,
  updateAppointment,
  updateBookingRequestStatus,
} from "@/app/actions/appointments";
import { FormModal } from "@/components/ui/form-modal";
import { toastError, toastSuccess } from "@/lib/toast";
import { MiniCalendar } from "./mini-calendar";
import {
  AppointmentForm,
  type AppointmentConflictItem,
  type AppointmentFormCustomer,
  type AppointmentFormValues,
  type AppointmentFormVehicle,
  type AppointmentFormWorkOrder,
  type AppointmentType,
} from "@/components/calendar/appointment-form";

export type CalendarAppointment = {
  id: string;
  appointment_type: AppointmentType;
  title: string;
  start_time: string;
  end_time: string;
  assigned_to: string | null;
  notes: string | null;
  customer_id: string | null;
  vehicle_id: string | null;
  work_order_id: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  vehicle_plate: string | null;
  vehicle_model: string | null;
  work_order_label: string | null;
};

type WorkOrderCalendarItem = {
  id: string;
  order_number: string | null;
  title: string | null;
  status: string;
  assigned_to: string | null;
  estimated_completion: string | null;
  scheduled_date: string | null;
  created_at: string | null;
  updated_at: string | null;
  pickup_scheduled_at: string | null;
  noShowDateKey: string | null;
  barPeriod: {
    start: string;
    end: string;
  };
  customer_name: string | null;
  customer_phone: string | null;
  vehicle_plate: string | null;
  vehicle_model: string | null;
};

export type PendingBookingRequestItem = {
  id: string;
  customer_name: string;
  customer_phone: string;
  customer_email: string | null;
  license_plate: string;
  vehicle_info: string | null;
  service_type: string;
  preferred_date: string;
  preferred_time: string;
  note: string | null;
  created_at: string;
};

type CalendarPageContentProps = {
  initialAppointments: CalendarAppointment[];
  customers: AppointmentFormCustomer[];
  vehicles: AppointmentFormVehicle[];
  workOrders: AppointmentFormWorkOrder[];
  workOrdersCalendar: WorkOrderCalendarItem[];
  mechanicNames: string[];
  businessName: string;
  currentUserName: string | null;
  workingHours: Array<{
    weekday: number;
    is_closed: boolean;
    opens_at: string | null;
    closes_at: string | null;
  }>;
  pendingBookings?: PendingBookingRequestItem[];
  rescheduleOrder?: {
    id: string;
    customer_id: string | null;
    vehicle_id: string | null;
    order_number: string | null;
    title: string | null;
    customer_name: string | null;
    vehicle_plate: string | null;
    vehicle_make: string | null;
    vehicle_model: string | null;
  } | null;
};

const dayHeaders = ["Po", "Út", "St", "Čt", "Pá", "So", "Ne"];
const workOrderStatusTabs: Array<{ value: string | null; label: string }> = [
  { value: null, label: "Vše" },
  { value: "received", label: "Přijato" },
  { value: "diagnosis", label: "Diagnostika" },
  { value: "in_progress", label: "V opravě" },
  { value: "waiting_parts", label: "Čeká na díly" },
  { value: "waiting_customer", label: "Čekající na zákazníka" },
  { value: "done", label: "Dokončeno" },
  { value: "delivered", label: "Vydáno" },
  { value: "odlozeno", label: "Odloženo" },
  { value: "pozastaveno", label: "Pozastaveno" },
];

const appointmentTypeClass: Record<AppointmentType, string> = {
  intake: "bg-orange-100 text-orange-700",
  diagnosis: "bg-blue-100 text-blue-700",
  pickup: "bg-green-100 text-green-700",
  blocked: "bg-red-100 text-red-700",
  other: "bg-blue-100 text-blue-700",
};
const workOrderStatusColor: Record<string, string> = {
  received:      "bg-orange-100 text-orange-700 border-orange-200",
  diagnosis:     "bg-sky-100 text-sky-700 border-sky-200",
  in_progress:   "bg-blue-100 text-blue-700 border-blue-200",
  waiting_parts: "bg-yellow-100 text-yellow-700 border-yellow-200",
  waiting_customer: "bg-brand-50 text-brand-700 border-brand-200",
  done:          "bg-green-100 text-green-700 border-green-200",
  delivered:     "bg-green-100 text-green-700 border-green-200",
  odlozeno:      "bg-yellow-100 text-yellow-700 border-yellow-200",
  pozastaveno:   "bg-gray-100 text-gray-500 border-gray-200",
};
const workOrderStatusDotColor: Record<string, string> = {
  received: "bg-orange-500",
  diagnosis: "bg-sky-500",
  in_progress: "bg-blue-500",
  waiting_parts: "bg-yellow-500",
  waiting_customer: "bg-brand-600",
  done: "bg-green-500",
  delivered: "bg-green-500",
  odlozeno: "bg-yellow-500",
  pozastaveno: "bg-gray-400",
};

const timeFormatter = new Intl.DateTimeFormat("cs-CZ", {
  hour: "2-digit",
  minute: "2-digit",
});

function formatAppointmentTimeRange(startIso: string, endIso: string): string {
  const start = new Date(startIso);
  if (Number.isNaN(start.getTime())) return "";
  const end = new Date(endIso);
  if (Number.isNaN(end.getTime())) return timeFormatter.format(start);
  return `${timeFormatter.format(start)}–${timeFormatter.format(end)}`;
}

const listDayFormatter = new Intl.DateTimeFormat("cs-CZ", {
  weekday: "long",
  day: "numeric",
  month: "numeric",
});

function addHours(date: Date, hours: number) {
  const copy = new Date(date);
  copy.setHours(copy.getHours() + hours);
  return copy;
}

function addDays(date: Date, days: number) {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

function startOfWeekMonday(date: Date) {
  const copy = new Date(date);
  const day = copy.getDay();
  const mondayDiff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + mondayDiff);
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

function toDateTimeLocalValue(input: string | Date) {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function getDefaultFormState(startDate?: Date, endDate?: Date): AppointmentFormValues {
  const start = startDate ?? addHours(new Date(), 1);
  const end = endDate ?? addHours(start, 1);

  return {
    appointment_type: "intake",
    assigned_to: "",
    title: "",
    start_time: toDateTimeLocalValue(start),
    end_time: toDateTimeLocalValue(end),
    customer_id: "",
    vehicle_id: "",
    work_order_id: "",
    notes: "",
    send_sms_confirmation: false,
  };
}

function normalizeAppointmentType(value: string): AppointmentType {
  if (value === "intake" || value === "new_intake") return "intake";
  if (value === "in_progress") return "other";
  if (value === "pickup") return "pickup";
  if (value === "blocked") return "blocked";
  if (value === "diagnosis") return "diagnosis";
  return "other";
}

function toDayKey(value: Date | string) {
  const date = typeof value === "string" ? new Date(value) : value;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDayKey(dayKey: string) {
  const [year, month, day] = dayKey.split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

type MonthWorkOrderEntry =
  | { type: "order"; order: WorkOrderCalendarItem }
  | { type: "pickup"; order: WorkOrderCalendarItem }
  | { type: "intake"; order: WorkOrderCalendarItem }
  | { type: "delivered"; order: WorkOrderCalendarItem }
  | { type: "no_show"; order: WorkOrderCalendarItem };

export function CalendarPageContent({
  initialAppointments,
  customers,
  vehicles,
  workOrders,
  workOrdersCalendar,
  mechanicNames,
  businessName,
  currentUserName,
  workingHours,
  pendingBookings = [],
  rescheduleOrder,
}: CalendarPageContentProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [appointments, setAppointments] = useState(
    initialAppointments.map((item) => ({
      ...item,
      appointment_type: normalizeAppointmentType(item.appointment_type),
    }))
  );
  const [bookingQueue, setBookingQueue] = useState<PendingBookingRequestItem[]>(pendingBookings);
  const [bookingBusyId, setBookingBusyId] = useState<string | null>(null);
  const [isModalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formInitialValues, setFormInitialValues] = useState<AppointmentFormValues>(getDefaultFormState());
  const [view, setView] = useState<"week" | "list">("week");
  const [mechanicFilterMode, setMechanicFilterMode] = useState<string>("mine");
  const [isMechanicDropdownOpen, setMechanicDropdownOpen] = useState(false);
  const [isViewDropdownOpen, setViewDropdownOpen] = useState(false);
  const [isStatusDropdownOpen, setStatusDropdownOpen] = useState(false);
  const [isDatePickerOpen, setDatePickerOpen] = useState(false);
  const [selectedStatus, setSelectedStatus] = useState<string | null>(null);
  const [currentWeekStart, setCurrentWeekStart] = useState(
    () => startOfWeekMonday(new Date())
  );
  const mechanicDropdownRef = useRef<HTMLDivElement | null>(null);
  const viewDropdownRef = useRef<HTMLDivElement | null>(null);
  const statusDropdownRef = useRef<HTMLDivElement | null>(null);
  const datePickerRef = useRef<HTMLDivElement | null>(null);

  void workingHours;

  const visibleMechanics = useMemo(() => {
    if (mechanicFilterMode === "mine") {
      return currentUserName ? [currentUserName] : mechanicNames;
    }
    if (mechanicFilterMode === "all") {
      return mechanicNames;
    }
    return [mechanicFilterMode];
  }, [currentUserName, mechanicFilterMode, mechanicNames]);

  const filteredWorkOrders = useMemo(() => {
    return workOrdersCalendar.filter((o) => {
      const matchesMechanic =
        visibleMechanics.length === 0 ||
        !o.assigned_to ||
        visibleMechanics.includes(o.assigned_to);
      const matchesStatus = selectedStatus === null || o.status === selectedStatus;
      return matchesMechanic && matchesStatus;
    });
  }, [workOrdersCalendar, visibleMechanics, selectedStatus]);

  useEffect(() => {
    if (mechanicFilterMode === "mine" || mechanicFilterMode === "all") return;
    if (!mechanicNames.includes(mechanicFilterMode)) {
      setMechanicFilterMode("all");
    }
  }, [mechanicFilterMode, mechanicNames]);

  useEffect(() => {
    if (!isMechanicDropdownOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (!mechanicDropdownRef.current?.contains(event.target as Node)) {
        setMechanicDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [isMechanicDropdownOpen]);

  useEffect(() => {
    if (!isViewDropdownOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (!viewDropdownRef.current?.contains(event.target as Node)) {
        setViewDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [isViewDropdownOpen]);

  useEffect(() => {
    if (!isStatusDropdownOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (!statusDropdownRef.current?.contains(event.target as Node)) {
        setStatusDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [isStatusDropdownOpen]);

  useEffect(() => {
    if (!isDatePickerOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (!datePickerRef.current?.contains(event.target as Node)) {
        setDatePickerOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [isDatePickerOpen]);

  useEffect(() => {
    if (!rescheduleOrder) return;
    setFormInitialValues((prev) => ({
      ...prev,
      title: rescheduleOrder.title ?? `Zakázka ${rescheduleOrder.order_number ?? ""}`,
      customer_id: rescheduleOrder.customer_id ?? "",
      vehicle_id: rescheduleOrder.vehicle_id ?? "",
      work_order_id: rescheduleOrder.id,
      notes: [
        rescheduleOrder.customer_name,
        rescheduleOrder.vehicle_plate,
        rescheduleOrder.vehicle_make,
        rescheduleOrder.vehicle_model,
      ]
        .filter(Boolean)
        .join(" · "),
    }));
    setModalOpen(true);
  }, [rescheduleOrder]);

  const conflictItems: AppointmentConflictItem[] = useMemo(
    () =>
      appointments.map((item) => ({
        id: item.id,
        title: item.title,
        start_time: item.start_time,
        end_time: item.end_time,
        customer_name: item.customer_name,
      })),
    [appointments]
  );

  const appointmentsByDay = useMemo(() => {
    const map = new Map<string, CalendarAppointment[]>();
    for (const item of appointments) {
      if (item.assigned_to && !visibleMechanics.includes(item.assigned_to)) {
        continue;
      }
      const key = toDayKey(item.start_time);
      if (!map.has(key)) map.set(key, []);
      map.get(key)?.push(item);
    }
    map.forEach((dayItems) => {
      dayItems.sort((a, b) => +new Date(a.start_time) - +new Date(b.start_time));
    });
    return map;
  }, [appointments, visibleMechanics]);

  const weekWorkOrdersByDay = useMemo(() => {
    const map = new Map<string, MonthWorkOrderEntry[]>();
    const weekStartKey = toDayKey(currentWeekStart);
    const weekEndKey = toDayKey(addDays(currentWeekStart, 6));

    for (const order of filteredWorkOrders) {
      if (order.status === "delivered") {
        const intakeKey = order.barPeriod.start;
        const deliveredKey = order.barPeriod.end;
        if (intakeKey >= weekStartKey && intakeKey <= weekEndKey) {
          if (!map.has(intakeKey)) map.set(intakeKey, []);
          map.get(intakeKey)?.push({ type: "intake", order });
        }
        if (deliveredKey >= weekStartKey && deliveredKey <= weekEndKey) {
          if (!map.has(deliveredKey)) map.set(deliveredKey, []);
          map.get(deliveredKey)?.push({ type: "delivered", order });
        }
      } else if (order.status !== "odlozeno" && order.status !== "zruseno") {
        const intakeKey = order.barPeriod.start;
        if (intakeKey >= weekStartKey && intakeKey <= weekEndKey) {
          if (!map.has(intakeKey)) map.set(intakeKey, []);
          map.get(intakeKey)?.push({ type: "intake", order });
        }

        const dayAfterIntakeKey = toDayKey(addDays(parseDayKey(order.barPeriod.start), 1));
        const periodStart = dayAfterIntakeKey > weekStartKey ? dayAfterIntakeKey : weekStartKey;
        const periodEnd = order.barPeriod.end < weekEndKey ? order.barPeriod.end : weekEndKey;

        if (periodStart <= periodEnd) {
          const endDate = parseDayKey(periodEnd);
          for (let cursor = parseDayKey(periodStart); cursor <= endDate; cursor = addDays(cursor, 1)) {
            const dayKey = toDayKey(cursor);
            if (!map.has(dayKey)) map.set(dayKey, []);
            map.get(dayKey)?.push({ type: "order", order });
          }
        }
      }

      const pickupKey = order.pickup_scheduled_at?.slice(0, 10);
      if (pickupKey && pickupKey > order.barPeriod.end && pickupKey >= weekStartKey && pickupKey <= weekEndKey) {
        if (!map.has(pickupKey)) map.set(pickupKey, []);
        map.get(pickupKey)?.push({ type: "pickup", order });
      }
    }

    map.forEach((dayEntries) => {
      const entryPriority: Record<MonthWorkOrderEntry["type"], number> = {
        order: 0,
        intake: 1,
        delivered: 2,
        pickup: 3,
        no_show: 4,
      };
      dayEntries.sort((left, right) => {
        if (left.order.barPeriod.start !== right.order.barPeriod.start) {
          return left.order.barPeriod.start < right.order.barPeriod.start ? -1 : 1;
        }
        const leftOrder = left.order.order_number ?? "";
        const rightOrder = right.order.order_number ?? "";
        if (leftOrder !== rightOrder) return leftOrder.localeCompare(rightOrder, "cs");
        if (left.type !== right.type) return entryPriority[left.type] - entryPriority[right.type];
        return left.order.id.localeCompare(right.order.id);
      });
    });

    return map;
  }, [filteredWorkOrders, currentWeekStart]);

  const noShowByDay = useMemo(() => {
    const map = new Map<string, WorkOrderCalendarItem[]>();
    for (const order of filteredWorkOrders) {
      if (order.status !== "odlozeno" || !order.noShowDateKey) continue;
      if (!map.has(order.noShowDateKey)) map.set(order.noShowDateKey, []);
      map.get(order.noShowDateKey)?.push(order);
    }
    map.forEach((orders) => {
      orders.sort((left, right) => {
        if (left.barPeriod.start !== right.barPeriod.start) {
          return left.barPeriod.start < right.barPeriod.start ? -1 : 1;
        }
        return (left.order_number ?? "").localeCompare(right.order_number ?? "", "cs");
      });
    });
    return map;
  }, [filteredWorkOrders]);
  const miniCalendarDayIndicators = useMemo(() => {
    const entriesByDay = new Map<string, Array<{ color: string; priority: number }>>();
    const addIndicator = (dayKey: string, color: string, priority: number) => {
      if (!dayKey) return;
      if (!entriesByDay.has(dayKey)) entriesByDay.set(dayKey, []);
      entriesByDay.get(dayKey)?.push({ color, priority });
    };

    for (const order of filteredWorkOrders) {
      const statusDotColor = workOrderStatusDotColor[order.status] ?? "bg-gray-400";

      if (order.status === "delivered") {
        addIndicator(order.barPeriod.start, workOrderStatusDotColor.received, 1);
        addIndicator(order.barPeriod.end, workOrderStatusDotColor.delivered, 2);
      } else if (order.status !== "odlozeno" && order.status !== "zruseno") {
        const endDate = parseDayKey(order.barPeriod.end);
        for (let cursor = parseDayKey(order.barPeriod.start); cursor <= endDate; cursor = addDays(cursor, 1)) {
          addIndicator(toDayKey(cursor), statusDotColor, 0);
        }
      }

      const pickupKey = order.pickup_scheduled_at?.slice(0, 10);
      if (pickupKey && pickupKey > order.barPeriod.end) {
        addIndicator(pickupKey, statusDotColor, 3);
      }
    }

    noShowByDay.forEach((orders, dayKey) => {
      if (orders.length > 0) {
        addIndicator(dayKey, "bg-gray-400", 4);
      }
    });

    const result = new Map<string, string[]>();
    entriesByDay.forEach((entries, dayKey) => {
      entries.sort((left, right) => left.priority - right.priority);
      const uniqueColors: string[] = [];
      for (const entry of entries) {
        if (!uniqueColors.includes(entry.color)) {
          uniqueColors.push(entry.color);
        }
        if (uniqueColors.length === 3) break;
      }
      if (uniqueColors.length > 0) {
        result.set(dayKey, uniqueColors);
      }
    });

    return result;
  }, [filteredWorkOrders, noShowByDay]);

  const overdueOrderIds = useMemo(() => {
    const todayKey = toDayKey(new Date());
    const exempt = ["done", "delivered", "pozastaveno"];
    return new Set(
      filteredWorkOrders
        .filter((o) => {
          const estimatedKey = o.estimated_completion?.slice(0, 10);
          return Boolean(estimatedKey && estimatedKey < todayKey && !exempt.includes(o.status));
        })
        .map((o) => o.id)
    );
  }, [filteredWorkOrders]);

  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(currentWeekStart, i)),
    [currentWeekStart]
  );

  const listEntriesByDay = useMemo(() => {
    const groups: Array<{
      dayKey: string;
      date: Date;
      entries: Array<
        | { type: "appointment"; item: CalendarAppointment }
        | MonthWorkOrderEntry
        | { type: "no_show"; order: WorkOrderCalendarItem }
      >;
    }> = [];

    for (let day = 0; day < 7; day += 1) {
      const date = addDays(currentWeekStart, day);
      const dayKey = toDayKey(date);
      const entries = [
        ...(appointmentsByDay.get(dayKey) ?? []).map((item) => ({ type: "appointment" as const, item })),
        ...(weekWorkOrdersByDay.get(dayKey) ?? []),
        ...(noShowByDay.get(dayKey) ?? []).map((order) => ({ type: "no_show" as const, order })),
      ];
      if (entries.length === 0) continue;
      groups.push({ dayKey, date, entries });
    }

    return groups;
  }, [currentWeekStart, appointmentsByDay, weekWorkOrdersByDay, noShowByDay]);


  const openCreateModal = (startDate?: Date, endDate?: Date) => {
    setEditingId(null);
    setFormInitialValues(getDefaultFormState(startDate, endDate));
    setModalOpen(true);
  };

  const openEditModal = (appointment: CalendarAppointment) => {
    setEditingId(appointment.id);
    setFormInitialValues({
      appointment_type: normalizeAppointmentType(appointment.appointment_type),
      assigned_to: appointment.assigned_to ?? "",
      title: appointment.title,
      start_time: toDateTimeLocalValue(appointment.start_time),
      end_time: toDateTimeLocalValue(appointment.end_time),
      customer_id: appointment.customer_id ?? "",
      vehicle_id: appointment.vehicle_id ?? "",
      work_order_id: appointment.work_order_id ?? "",
      notes: appointment.notes ?? "",
      send_sms_confirmation: false,
    });
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingId(null);
  };

  const handleFormSubmit = (values: AppointmentFormValues) => {
    const startDate = new Date(values.start_time);
    const endDate = new Date(values.end_time);
    if (!values.title.trim() || Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      toastError("Vyplňte typ práce, začátek a konec termínu.");
      return;
    }

    startTransition(async () => {
      const fd = new FormData();
      fd.set("appointment_type", values.appointment_type);
      fd.set("customer_id", values.customer_id);
      fd.set("vehicle_id", values.vehicle_id);
      fd.set("work_order_id", values.work_order_id);
      fd.set("assigned_to", values.assigned_to);
      fd.set("title", values.title.trim());
      fd.set("start_time", startDate.toISOString());
      fd.set("end_time", endDate.toISOString());
      fd.set("notes", values.notes.trim());

      if (!editingId) {
        const result = await createAppointment(fd);
        if (!result.success || !result.data) {
          toastError(result.error ?? "Termín se nepodařilo vytvořit.");
          return;
        }
        const created = result.data;
        const customerName = customers.find((item) => item.id === created.customer_id)?.full_name ?? null;
        const selectedVehicle = vehicles.find((item) => item.id === created.vehicle_id);
        const vehicleLabel = selectedVehicle ? selectedVehicle.license_plate : null;
        const vehicleModel = selectedVehicle
          ? [selectedVehicle.make, selectedVehicle.model].filter(Boolean).join(" ") || null
          : null;
        const selectedOrder = workOrders.find((item) => item.id === created.work_order_id);

        setAppointments((prev) => [
          ...prev,
          {
            ...created,
            appointment_type: normalizeAppointmentType(created.appointment_type),
            customer_name: customerName,
            customer_phone: null,
            vehicle_plate: vehicleLabel,
            vehicle_model: vehicleModel,
            assigned_to: values.assigned_to.trim() || null,
            work_order_label: selectedOrder
              ? `${selectedOrder.order_number ?? "Zakázka"} · ${selectedOrder.title}`
              : null,
          },
        ]);
        toastSuccess("Termín byl vytvořen.");
        closeModal();
        return;
      }

      const result = await updateAppointment(editingId, fd);
      if (!result.success || !result.data) {
        toastError(result.error ?? "Termín se nepodařilo upravit.");
        return;
      }
      const updated = result.data;
      const customerName = customers.find((item) => item.id === updated.customer_id)?.full_name ?? null;
      const selectedVehicle = vehicles.find((item) => item.id === updated.vehicle_id);
      const vehicleLabel = selectedVehicle ? selectedVehicle.license_plate : null;
      const vehicleModel = selectedVehicle
        ? [selectedVehicle.make, selectedVehicle.model].filter(Boolean).join(" ") || null
        : null;
      const selectedOrder = workOrders.find((item) => item.id === updated.work_order_id);

      setAppointments((prev) =>
        prev.map((item) =>
          item.id === editingId
            ? {
                ...updated,
                appointment_type: normalizeAppointmentType(updated.appointment_type),
                customer_name: customerName,
                customer_phone: null,
                vehicle_plate: vehicleLabel,
                vehicle_model: vehicleModel,
                assigned_to: values.assigned_to.trim() || null,
                work_order_label: selectedOrder
                  ? `${selectedOrder.order_number ?? "Zakázka"} · ${selectedOrder.title}`
                  : null,
              }
            : item
        )
      );
      toastSuccess("Termín byl upraven.");
      closeModal();
    });
  };

  const handleDelete = () => {
    if (!editingId) return;
    startTransition(async () => {
      const result = await deleteAppointment(editingId);
      if (!result.success) {
        toastError(result.error ?? "Termín se nepodařilo smazat.");
        return;
      }
      setAppointments((prev) => prev.filter((item) => item.id !== editingId));
      toastSuccess("Termín byl smazán.");
      closeModal();
    });
  };

  const handleAppointmentCardClick = (appointment: CalendarAppointment) => {
    openEditModal(appointment);
  };

  const currentViewLabel = useMemo(() => {
    if (view === "week" || view === "list") {
      const weekEnd = addDays(currentWeekStart, 6);
      const dayNumber = new Intl.DateTimeFormat("cs-CZ", { day: "numeric" });
      const rangeFormatter = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "long" });
      if (
        currentWeekStart.getMonth() === weekEnd.getMonth() &&
        currentWeekStart.getFullYear() === weekEnd.getFullYear()
      ) {
        return `Týden ${dayNumber.format(currentWeekStart)}–${rangeFormatter.format(weekEnd)}`;
      }
      return `Týden ${rangeFormatter.format(currentWeekStart)} – ${rangeFormatter.format(weekEnd)}`;
    }
    return "";
  }, [view, currentWeekStart]);

  const goToPrevious = () => {
    if (view === "week" || view === "list") {
      setCurrentWeekStart((prev) => addDays(prev, -7));
    }
  };

  const goToNext = () => {
    if (view === "week" || view === "list") {
      setCurrentWeekStart((prev) => addDays(prev, 7));
    }
  };

  const goToToday = () => {
    const now = new Date();
    if (view === "week" || view === "list") {
      setCurrentWeekStart(startOfWeekMonday(now));
    }
  };

  const mechanicFilterLabel = useMemo(() => {
    if (mechanicFilterMode === "mine") return "Můj kalendář";
    if (mechanicFilterMode === "all") return "Všichni mechanici";
    return mechanicFilterMode;
  }, [mechanicFilterMode]);
  const selectedStatusLabel = useMemo(
    () => workOrderStatusTabs.find((tab) => tab.value === selectedStatus)?.label ?? "Vše",
    [selectedStatus]
  );
  const viewLabel = useMemo(() => {
    if (view === "week") return "Týden";
    return "Seznam";
  }, [view]);

  const handleBookingConfirm = (id: string) => {
    setBookingBusyId(id);
    startTransition(async () => {
      const res = await updateBookingRequestStatus(id, "confirmed");
      setBookingBusyId(null);
      if (!res.success) {
        toastError(res.error ?? "Rezervaci se nepodařilo potvrdit.");
        return;
      }
      setBookingQueue((prev) => prev.filter((b) => b.id !== id));
      toastSuccess("Online rezervace byla potvrzena v kalendáři.");
      router.refresh();
    });
  };

  const handleBookingDismiss = (id: string) => {
    setBookingBusyId(id);
    startTransition(async () => {
      const res = await updateBookingRequestStatus(id, "cancelled");
      setBookingBusyId(null);
      if (!res.success) {
        toastError(res.error ?? "Rezervaci se nepodařilo zamítnout.");
        return;
      }
      setBookingQueue((prev) => prev.filter((b) => b.id !== id));
      toastSuccess("Online rezervace byla zamítnuta a termín odstraněn.");
      router.refresh();
    });
  };

  const handleBookingConvert = (id: string) => {
    setBookingBusyId(id);
    startTransition(async () => {
      const res = await convertBookingRequestToWorkOrder(id);
      setBookingBusyId(null);
      if (!res.success || !res.workOrderId) {
        toastError(res.error ?? "Zakázku se nepodařilo založit.");
        return;
      }
      setBookingQueue((prev) => prev.filter((b) => b.id !== id));
      toastSuccess("Zakázka z online rezervace byla založena.");
      router.push(`/dashboard/zakazky/${res.workOrderId}`);
    });
  };

  return (
    <section className="flex h-[calc(100vh-90px)] flex-col overflow-hidden">
      {bookingQueue.length > 0 ? (
        <div className="mb-2 shrink-0 rounded-xl border border-brand-200 bg-brand-50/70 px-3.5 py-2.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-brand-900">
              <Inbox className="h-4 w-4 text-brand-600" />
              <span>Nové online rezervace ({bookingQueue.length})</span>
            </div>
            <span className="text-[11px] text-brand-700">Termíny jsou předběžně zapsané v kalendáři</span>
          </div>
          <div className="flex max-h-32 flex-col gap-1.5 overflow-y-auto pr-1">
            {bookingQueue.map((booking) => (
              <div
                key={booking.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-100 bg-white px-3 py-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-slate-900">
                    {booking.preferred_date} {booking.preferred_time} · {booking.service_type}
                  </p>
                  <p className="truncate text-slate-600">
                    {booking.customer_name} ({booking.customer_phone}) ·{" "}
                    <span className="font-medium text-brand-700">{booking.license_plate}</span>
                    {booking.vehicle_info ? ` · ${booking.vehicle_info}` : ""}
                    {booking.note ? ` · „${booking.note}“` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={bookingBusyId === booking.id}
                    onClick={() => handleBookingConvert(booking.id)}
                    className="inline-flex h-7 items-center gap-1 rounded-md bg-brand-600 px-2.5 text-xs font-medium text-white hover:bg-brand-700 disabled:opacity-50"
                  >
                    <ClipboardPlus className="h-3.5 w-3.5" />
                    Založit zakázku
                  </button>
                  <button
                    type="button"
                    disabled={bookingBusyId === booking.id}
                    onClick={() => handleBookingConfirm(booking.id)}
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Potvrdit
                  </button>
                  <button
                    type="button"
                    disabled={bookingBusyId === booking.id}
                    onClick={() => handleBookingDismiss(booking.id)}
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                    title="Zamítnout rezervaci"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <div className="mb-1 flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-2.5 py-1">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg border border-gray-200 bg-white p-1">
              <button
                type="button"
                className="flex h-7 items-center justify-center rounded-md px-3 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-100"
                onClick={goToToday}
              >
                Dnes
              </button>
              <span className="h-5 w-px bg-gray-200" />
              <button
                type="button"
                className="flex h-7 w-7 items-center justify-center rounded-md text-ink-secondary transition-colors hover:bg-gray-100 hover:text-gray-700"
                onClick={goToPrevious}
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <p className="w-60 shrink-0 whitespace-nowrap px-1 text-center text-sm font-semibold capitalize text-gray-900">{currentViewLabel}</p>
              <button
                type="button"
                className="flex h-7 w-7 items-center justify-center rounded-md text-ink-secondary transition-colors hover:bg-gray-100 hover:text-gray-700"
                onClick={goToNext}
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <div className="relative" ref={datePickerRef}>
              <button
                type="button"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-700 transition-colors hover:border-gray-300"
                onClick={() => setDatePickerOpen((prev) => !prev)}
                title="Vybrat datum"
                aria-label="Vybrat datum"
              >
                <CalendarDays className="h-4 w-4" />
              </button>
              {isDatePickerOpen && (
                <div className="absolute left-0 z-30 mt-1 rounded-xl border border-gray-200 bg-white p-3 shadow-lg">
                  <MiniCalendar
                    selectedDate={currentWeekStart}
                    dayIndicators={miniCalendarDayIndicators}
                    onSelectDate={(date) => {
                      setCurrentWeekStart(startOfWeekMonday(date));
                      setDatePickerOpen(false);
                    }}
                  />
                </div>
              )}
            </div>
          </div>

          <div className="flex min-w-0 items-center gap-2">
            <div className="relative shrink-0" ref={mechanicDropdownRef}>
              <button
                type="button"
                onClick={() => setMechanicDropdownOpen((prev) => !prev)}
                className="flex h-9 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700 hover:border-gray-300"
              >
                <span className="truncate">{mechanicFilterLabel}</span>
                <ChevronDown className="h-4 w-4 text-ink-secondary" />
              </button>
              {isMechanicDropdownOpen && (
                <div className="absolute right-0 z-30 mt-1 w-56 rounded-xl border border-gray-200 bg-white p-1 shadow-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setMechanicFilterMode("mine");
                      setMechanicDropdownOpen(false);
                    }}
                    className={`flex w-full items-center rounded-lg px-2 py-2 text-left text-sm ${
                      mechanicFilterMode === "mine"
                        ? "bg-brand-50 text-brand-700"
                        : "text-gray-700 hover:bg-gray-50"
                    }`}
                  >
                    Můj kalendář
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMechanicFilterMode("all");
                      setMechanicDropdownOpen(false);
                    }}
                    className={`flex w-full items-center rounded-lg px-2 py-2 text-left text-sm ${
                      mechanicFilterMode === "all"
                        ? "bg-brand-50 text-brand-700"
                        : "text-gray-700 hover:bg-gray-50"
                    }`}
                  >
                    Všichni mechanici
                  </button>
                  <div className="my-1 border-t border-gray-100" />
                  {mechanicNames.map((name) => (
                    <button
                      key={`mechanic-option-${name}`}
                      type="button"
                      onClick={() => {
                        setMechanicFilterMode(name);
                        setMechanicDropdownOpen(false);
                      }}
                      className={`flex w-full items-center rounded-lg px-2 py-2 text-left text-sm ${
                        mechanicFilterMode === name
                          ? "bg-brand-50 text-brand-700"
                          : "text-gray-700 hover:bg-gray-50"
                      }`}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="relative shrink-0" ref={statusDropdownRef}>
              <button
                type="button"
                onClick={() => setStatusDropdownOpen((prev) => !prev)}
                className="flex h-9 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700 hover:border-gray-300"
              >
                <span>{selectedStatusLabel}</span>
                <ChevronDown className="h-4 w-4 text-ink-secondary" />
              </button>
              {isStatusDropdownOpen && (
                <div className="absolute right-0 z-30 mt-1 w-48 rounded-xl border border-gray-200 bg-white p-1 shadow-lg">
                  {workOrderStatusTabs.map((tab) => {
                    const isActive = tab.value === selectedStatus;
                    return (
                      <button
                        key={`status-${tab.value ?? "all"}`}
                        type="button"
                        onClick={() => {
                          setSelectedStatus(tab.value);
                          setStatusDropdownOpen(false);
                        }}
                        className={`flex w-full items-center rounded-lg px-2 py-2 text-left text-sm ${
                          isActive
                            ? "bg-brand-50 text-brand-700"
                            : "text-gray-700 hover:bg-gray-50"
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="relative shrink-0" ref={viewDropdownRef}>
              <button
                type="button"
                onClick={() => setViewDropdownOpen((prev) => !prev)}
                className="flex h-9 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700 hover:border-gray-300"
              >
                <span>{viewLabel}</span>
                <ChevronDown className="h-4 w-4 text-ink-secondary" />
              </button>
              {isViewDropdownOpen && (
                <div className="absolute right-0 z-30 mt-1 w-40 rounded-xl border border-gray-200 bg-white p-1 shadow-lg">
                  {([
                    { id: "week", label: "Týden" },
                    { id: "list", label: "Seznam" },
                  ] as const).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setView(item.id);
                        setViewDropdownOpen(false);
                      }}
                      className={`flex w-full items-center rounded-lg px-2 py-2 text-left text-sm ${
                        view === item.id
                          ? "bg-brand-50 text-brand-700"
                          : "text-gray-700 hover:bg-gray-50"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-hidden">

        {view === "week" && (
          <div className="flex h-full min-h-0 flex-col">
            <div className="flex min-h-0 flex-1 overflow-x-auto overflow-y-hidden">
              <div className="flex min-h-0 w-full min-w-[840px] flex-col">
                <div className="grid shrink-0 grid-cols-7 border-b border-gray-100">
                  {weekDays.map((day, index) => {
                    const isToday = isSameDay(day, new Date());
                    const dayName = dayHeaders[index] ?? "";
                    return (
                      <div
                        key={day.toISOString()}
                        className="border-r border-gray-100 p-2 text-center last:border-r-0"
                      >
                        <p className="text-xs font-medium uppercase tracking-wide text-ink-tertiary">
                          {dayName}
                        </p>
                        <p className={`mt-1 text-3xl font-bold leading-none ${isToday ? "text-brand-600" : "text-gray-900"}`}>
                          {day.getDate()}
                        </p>
                      </div>
                    );
                  })}
                </div>

                <div className="grid min-h-0 flex-1 grid-cols-7 overflow-y-auto">
                  {weekDays.map((day) => {
                    const key = toDayKey(day);
                    const dayOrders = weekWorkOrdersByDay.get(key) ?? [];
                    const dayEntries = [
                      ...(appointmentsByDay.get(key) ?? []).map((item) => ({ type: "appointment" as const, item })),
                      ...dayOrders,
                      ...(noShowByDay.get(key) ?? []).map((order) => ({ type: "no_show" as const, order })),
                    ];
                    const visibleEntries = dayEntries;
                    const statusAccentClass = (status: string) =>
                      ({
                        received: "border-l-orange-500",
                        diagnosis: "border-l-sky-500",
                        in_progress: "border-l-blue-500",
                        waiting_parts: "border-l-yellow-500",
                        waiting_customer: "border-l-brand-600",
                        done: "border-l-green-500",
                        delivered: "border-l-green-500",
                        odlozeno: "border-l-yellow-500",
                        pozastaveno: "border-l-gray-500",
                      }[status] ?? "border-l-gray-400");
                    const appointmentAccentClass: Record<AppointmentType, string> = {
                      intake: "border-l-orange-500",
                      diagnosis: "border-l-blue-500",
                      pickup: "border-l-green-500",
                      blocked: "border-l-red-500",
                      other: "border-l-blue-500",
                    };

                    return (
                      <div
                        key={key}
                        className="border-r border-gray-100 p-2 last:border-r-0"
                      >
                        <div className="space-y-3">
                          {visibleEntries.map((entry) => {
                            if (entry.type === "appointment") {
                              const timeRange = formatAppointmentTimeRange(entry.item.start_time, entry.item.end_time);
                              return (
                                <button
                                  key={`week-appointment-${entry.item.id}`}
                                  type="button"
                                  onClick={() => handleAppointmentCardClick(entry.item)}
                                  className={`w-full border-l-2 border-transparent px-2 py-2 text-left transition-colors hover:bg-gray-50 ${appointmentAccentClass[entry.item.appointment_type]}`}
                                >
                                  {timeRange ? (
                                    <p className="text-[11px] font-medium text-ink-tertiary">{timeRange}</p>
                                  ) : null}
                                  <p className="truncate text-sm font-semibold">
                                    {entry.item.vehicle_plate ?? entry.item.title}
                                  </p>
                                  <p className="truncate text-xs text-ink-secondary">
                                    {entry.item.customer_name ?? entry.item.title}
                                  </p>
                                </button>
                              );
                            }

                            if (entry.type === "intake") {
                              return (
                                <button
                                  key={`week-intake-${entry.order.id}`}
                                  type="button"
                                  onClick={() => router.push(`/dashboard/zakazky/${entry.order.id}`)}
                                  className="w-full border-l-2 border-l-orange-500 border-transparent px-2 py-2 text-left transition-colors hover:bg-gray-50"
                                >
                                  <p className="truncate text-sm font-semibold">
                                    {(entry.order.vehicle_plate ?? entry.order.order_number ?? "Zakázka") +
                                      (entry.order.customer_name ? ` · ${entry.order.customer_name}` : "")}
                                  </p>
                                  <p className="truncate text-xs text-ink-secondary">Přijato</p>
                                </button>
                              );
                            }

                            if (entry.type === "delivered") {
                              return (
                                <button
                                  key={`week-delivered-${entry.order.id}`}
                                  type="button"
                                  onClick={() => router.push(`/dashboard/zakazky/${entry.order.id}`)}
                                  className="w-full border-l-2 border-l-green-500 border-transparent px-2 py-2 text-left transition-colors hover:bg-gray-50"
                                >
                                  <p className="truncate text-sm font-semibold">
                                    {(entry.order.vehicle_plate ?? entry.order.order_number ?? "Zakázka") +
                                      (entry.order.customer_name ? ` · ${entry.order.customer_name}` : "")}
                                  </p>
                                  <p className="truncate text-xs text-ink-secondary">Vydáno</p>
                                </button>
                              );
                            }

                            if (entry.type === "no_show") {
                              return (
                                <button
                                  key={`week-no-show-${entry.order.id}`}
                                  type="button"
                                  onClick={() => router.push(`/dashboard/zakazky/${entry.order.id}`)}
                                  className="w-full border-l-2 border-l-gray-400 px-2 py-2 text-left text-ink-secondary transition-colors hover:bg-gray-50"
                                >
                                  <p className="truncate text-sm font-semibold line-through">
                                    {(entry.order.vehicle_plate ?? entry.order.order_number ?? "Zakázka") +
                                      (entry.order.customer_name ? ` · ${entry.order.customer_name}` : "")}
                                  </p>
                                  <p className="truncate text-xs text-ink-secondary line-through">
                                    {entry.order.title ?? " "}
                                  </p>
                                </button>
                              );
                            }

                            const order = entry.order;
                            const isOverdue = overdueOrderIds.has(order.id);
                            const accentClass = isOverdue
                              ? "border-l-red-500"
                              : statusAccentClass(order.status);
                            return (
                              <button
                                key={`week-${entry.type}-${order.id}`}
                                type="button"
                                onClick={() => router.push(`/dashboard/zakazky/${order.id}`)}
                                className={`w-full border-l-2 border-transparent px-2 py-2 text-left transition-colors hover:bg-gray-50 ${accentClass}`}
                              >
                                <p className="truncate text-sm font-semibold">
                                  {(order.vehicle_plate ?? order.order_number ?? "Zakázka") +
                                    (order.customer_name ? ` · ${order.customer_name}` : "")}
                                </p>
                                <p className="truncate text-xs text-ink-secondary">{order.title ?? " "}</p>
                              </button>
                            );
                          })}
                          {dayEntries.length === 0 ? (
                            <button
                              type="button"
                              className="flex h-20 w-full items-center justify-center rounded-lg border border-dashed border-gray-200 text-ink-tertiary transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-500"
                              onClick={() => {
                                const start = new Date(day);
                                start.setHours(9, 0, 0, 0);
                                openCreateModal(start, addHours(start, 1));
                              }}
                            >
                              <Plus className="h-5 w-5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="flex h-20 w-full items-center justify-center rounded-lg border border-dashed border-gray-200 text-ink-tertiary transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-500"
                              onClick={() => {
                                const start = new Date(day);
                                start.setHours(9, 0, 0, 0);
                                openCreateModal(start, addHours(start, 1));
                              }}
                            >
                              <Plus className="h-5 w-5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {view === "list" && (
          <div className="flex h-full min-h-0 flex-col">
            <div className="card min-h-0 flex-1 overflow-y-auto rounded-xl bg-white p-3">
              {listEntriesByDay.length === 0 ? (
                <div className="flex h-full min-h-[200px] items-center justify-center text-sm text-ink-tertiary">
                  V tomto týdnu nejsou žádné položky.
                </div>
              ) : (
                <div className="space-y-4">
                  {listEntriesByDay.map((group) => {
                    const isToday = isSameDay(group.date, new Date());
                    return (
                      <section key={group.dayKey} className="rounded-xl border border-gray-100 bg-white p-3">
                        <div className="mb-2 flex items-center justify-between">
                          <h3 className="text-sm font-semibold capitalize text-gray-900">
                            {listDayFormatter.format(group.date)}
                          </h3>
                          {isToday ? (
                            <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-medium text-brand-700">
                              Dnes
                            </span>
                          ) : null}
                        </div>

                        <div className="space-y-1.5">
                          {group.entries.map((entry) => {
                            if (entry.type === "appointment") {
                              const timeRange = formatAppointmentTimeRange(entry.item.start_time, entry.item.end_time);
                              return (
                                <button
                                  key={`list-appointment-${entry.item.id}`}
                                  type="button"
                                  className={`flex w-full items-start gap-2 rounded-lg border border-gray-100 px-3 py-2 text-left ${appointmentTypeClass[entry.item.appointment_type]}`}
                                  onClick={() => handleAppointmentCardClick(entry.item)}
                                >
                                  <span
                                    className={`mt-1 h-3 w-3 shrink-0 rounded-full ${appointmentTypeClass[entry.item.appointment_type]}`}
                                  />
                                  <span className="min-w-0">
                                    <span className="block truncate text-base font-medium">
                                      {timeRange ? `${timeRange} · ` : ""}
                                      {entry.item.vehicle_plate ?? entry.item.title}
                                    </span>
                                    <span className="block truncate text-sm opacity-80">
                                      {entry.item.customer_name ?? entry.item.title}
                                    </span>
                                  </span>
                                </button>
                              );
                            }

                            if (entry.type === "order") {
                              const statusClass =
                                workOrderStatusColor[entry.order.status] ??
                                "bg-gray-100 text-gray-600 border-gray-200";
                              return (
                                <button
                                  key={`list-order-${entry.order.id}-${group.dayKey}`}
                                  type="button"
                                  className={`flex w-full items-start gap-2 rounded-lg border border-gray-100 px-3 py-2 text-left ${statusClass}`}
                                  onClick={() => router.push(`/dashboard/zakazky/${entry.order.id}`)}
                                >
                                  <span className={`mt-1 h-3 w-3 shrink-0 rounded-full ${statusClass}`} />
                                  <span className="min-w-0">
                                    <span className="block truncate text-base font-medium">
                                      {(entry.order.vehicle_plate ?? entry.order.order_number ?? "Zakázka") +
                                        (entry.order.customer_name ? ` · ${entry.order.customer_name}` : "")}
                                    </span>
                                    <span className="block truncate text-sm opacity-80">
                                      {entry.order.title ?? " "}
                                    </span>
                                  </span>
                                </button>
                              );
                            }

                            if (entry.type === "pickup") {
                              const statusClass =
                                workOrderStatusColor[entry.order.status] ??
                                "bg-gray-100 text-gray-600 border-gray-200";
                              return (
                                <button
                                  key={`list-pickup-${entry.order.id}-${group.dayKey}`}
                                  type="button"
                                  className={`flex w-full items-start gap-2 rounded-lg border border-gray-100 px-3 py-2 text-left ${statusClass}`}
                                  onClick={() => router.push(`/dashboard/zakazky/${entry.order.id}`)}
                                >
                                  <span className={`mt-1 h-3 w-3 shrink-0 rounded-full ${statusClass}`} />
                                  <span className="min-w-0">
                                    <span className="block truncate text-base font-medium">
                                      {(entry.order.vehicle_plate ?? entry.order.order_number ?? "Zakázka") +
                                        (entry.order.customer_name ? ` · ${entry.order.customer_name}` : "")}
                                    </span>
                                    <span className="block truncate text-sm opacity-80">Výdej</span>
                                  </span>
                                </button>
                              );
                            }

                            if (entry.type === "intake") {
                              const statusClass =
                                workOrderStatusColor.received ??
                                "bg-orange-100 text-orange-700 border-orange-200";
                              return (
                                <button
                                  key={`list-intake-${entry.order.id}-${group.dayKey}`}
                                  type="button"
                                  className={`flex w-full items-start gap-2 rounded-lg border border-gray-100 px-3 py-2 text-left ${statusClass}`}
                                  onClick={() => router.push(`/dashboard/zakazky/${entry.order.id}`)}
                                >
                                  <span className={`mt-1 h-3 w-3 shrink-0 rounded-full ${statusClass}`} />
                                  <span className="min-w-0">
                                    <span className="block truncate text-base font-medium">
                                      {(entry.order.vehicle_plate ?? entry.order.order_number ?? "Zakázka") +
                                        (entry.order.customer_name ? ` · ${entry.order.customer_name}` : "")}
                                    </span>
                                    <span className="block truncate text-sm opacity-80">Přijato</span>
                                  </span>
                                </button>
                              );
                            }

                            if (entry.type === "delivered") {
                              const statusClass =
                                workOrderStatusColor.delivered ??
                                "bg-green-100 text-green-700 border-green-200";
                              return (
                                <button
                                  key={`list-delivered-${entry.order.id}-${group.dayKey}`}
                                  type="button"
                                  className={`flex w-full items-start gap-2 rounded-lg border border-gray-100 px-3 py-2 text-left ${statusClass}`}
                                  onClick={() => router.push(`/dashboard/zakazky/${entry.order.id}`)}
                                >
                                  <span className={`mt-1 h-3 w-3 shrink-0 rounded-full ${statusClass}`} />
                                  <span className="min-w-0">
                                    <span className="block truncate text-base font-medium">
                                      {(entry.order.vehicle_plate ?? entry.order.order_number ?? "Zakázka") +
                                        (entry.order.customer_name ? ` · ${entry.order.customer_name}` : "")}
                                    </span>
                                    <span className="block truncate text-sm opacity-80">Vydáno</span>
                                  </span>
                                </button>
                              );
                            }

                            return (
                              <button
                                key={`list-no-show-${entry.order.id}-${group.dayKey}`}
                                type="button"
                                className="flex w-full items-start gap-2 rounded-lg border border-gray-100 bg-gray-100 px-3 py-2 text-left text-ink-secondary"
                                onClick={() => router.push(`/dashboard/zakazky/${entry.order.id}`)}
                              >
                                <span className="mt-1 h-3 w-3 shrink-0 rounded-full bg-gray-400" />
                                <span className="min-w-0 line-through">
                                  <span className="block truncate text-base font-medium">
                                    {(entry.order.vehicle_plate ?? entry.order.order_number ?? "Zakázka") +
                                      (entry.order.customer_name ? ` · ${entry.order.customer_name}` : "")}
                                  </span>
                                  <span className="block truncate text-sm opacity-80">
                                    {entry.order.title ?? " "}
                                  </span>
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </section>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      </div>

      <FormModal title={editingId ? "Detail termínu" : "Přidat termín"} isOpen={isModalOpen} onClose={closeModal}>
        {editingId && formInitialValues.work_order_id ? (
          <div className="mb-4 flex items-center justify-between rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm">
            <span className="text-brand-800">Termín je propojen se zakázkou.</span>
            <Link
              href={`/dashboard/zakazky/${formInitialValues.work_order_id}`}
              className="font-semibold text-brand-700 underline hover:text-brand-800"
            >
              Otevřít zakázku
            </Link>
          </div>
        ) : null}
        <AppointmentForm
          key={editingId ?? "create"}
          mode={editingId ? "edit" : "create"}
          businessName={businessName}
          customers={customers}
          vehicles={vehicles}
          workOrders={workOrders}
          mechanicNames={mechanicNames}
          existingAppointments={conflictItems}
          editingAppointmentId={editingId}
          isSubmitting={isPending}
          initialValues={formInitialValues}
          onSubmit={handleFormSubmit}
          onCancel={closeModal}
          onDelete={editingId ? handleDelete : undefined}
        />
      </FormModal>
    </section>
  );
}
