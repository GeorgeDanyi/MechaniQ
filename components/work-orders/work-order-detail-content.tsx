"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Car,
  Calendar,
  CalendarCheck,
  Check as CheckIcon,
  Gauge,
  Mail,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Phone,
  Tag,
  Trash2,
  User,
  UserCheck,
} from "lucide-react";
import {
  addWorkOrderNote,
  addWorkOrderItem,
  deleteWorkOrder,
  deleteWorkOrderItem,
  sendWorkOrderSmsFromTemplate,
  updatePickupScheduledAt,
  updateWorkOrderDescription,
  updateWorkOrderItem,
  updateWorkOrderMechanic,
  updateWorkOrderStatus,
} from "@/app/actions/work-orders";
import { Button } from "@/components/ui/button";
import { FormModal } from "@/components/ui/form-modal";
import { PriceListPicker, type PriceListItemOption } from "@/components/ui/price-list-picker";
import { VoiceInputButton } from "@/components/ui/voice-input-button";
import { CustomerPortalCard } from "@/components/work-orders/CustomerPortalCard";
import { WorkOrderTimer } from "@/components/work-orders/work-order-timer";
import { VehicleIntakeInspection } from "@/components/work-orders/VehicleIntakeInspection";
import { WorkOrderDvi } from "@/components/work-orders/WorkOrderDvi";
import { WorkOrderPhotos } from "@/components/work-orders/WorkOrderPhotos";
import { WorkOrderStatus } from "@/components/ui/status-badge";
import type { ApprovalStatus } from "@/lib/database.types";
import type { DviInspectionItem } from "@/lib/dvi-types";
import { SMS_FEATURE_ENABLED } from "@/lib/feature-flags";
import type { DamageMarker } from "@/lib/intake-types";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toastError, toastSuccess } from "@/lib/toast";
import { formatLicensePlate } from "@/lib/vehicle-format";
import { getWorkOrderStatusMeta } from "@/lib/work-order-statuses";

type WorkOrderItemRow = {
  id: string;
  item_type: "labor" | "part";
  name: string;
  quantity: number;
  unit_price: number | null;
  total_price: number | null;
  inventory_item_id?: string | null;
  cost_price?: number | null;
};

type InventoryPickerOption = {
  id: string;
  sku: string | null;
  name: string;
  unit: string;
  quantity: number;
  purchase_price: number;
  sale_price: number;
};

type InvoiceRow = {
  id: string;
  invoice_number: string | null;
  status: string;
  total: number;
  issue_date: string | null;
  due_date: string | null;
};

type WorkOrderStatusLogRow = {
  id: string;
  from_status: WorkOrderStatus | null;
  to_status: WorkOrderStatus;
  author_name: string;
  created_at: string;
};

type WorkOrderNoteRow = {
  id: string;
  user_id: string;
  content: string;
  note_type: "internal" | "customer" | "status_change";
  created_at: string;
  author_name: string;
};

type SmsLogRow = {
  id: string;
  message: string;
  status: "sent" | "failed" | "pending";
  phone: string;
  created_at: string;
};

type WorkOrderDetailContentProps = {
  order: {
    id: string;
    order_number: string | null;
    title?: string | null;
    status: WorkOrderStatus;
    approval_status?: ApprovalStatus;
    public_token?: string | null;
    approval_requested_at?: string | null;
    approval_responded_at?: string | null;
    approval_customer_note?: string | null;
    approval_approved_item_ids?: string[] | null;
    assigned_to: string | null;
    description: string | null;
    scheduled_date?: string | null;
    estimated_completion: string | null;
    pickup_scheduled_at?: string | null;
    intake_damage_markers?: DamageMarker[];
    intake_fuel_level?: number | null;
    intake_mileage?: number | null;
    customer_signature_data_url?: string | null;
    customer_signed_at?: string | null;
    timer_is_running?: boolean;
    timer_started_at?: string | null;
    timer_total_seconds?: number;
    created_at: string;
  };
  customer: {
    id: string;
    full_name: string;
    phone: string | null;
    email: string | null;
  };
  vehicle: {
    id: string;
    license_plate: string;
    make: string | null;
    model: string | null;
    year: number | null;
    mileage: number | null;
  };
  initialItems: WorkOrderItemRow[];
  timeline: WorkOrderStatusLogRow[];
  initialNotes: WorkOrderNoteRow[];
  smsLogs: SmsLogRow[];
  invoices: InvoiceRow[];
  currentUserId: string;
  tenantUserId?: string;
  canAccessFinance?: boolean;
  isVatPayer?: boolean;
  priceListItems?: PriceListItemOption[];
  inventoryItems?: InventoryPickerOption[];
  initialInspections?: DviInspectionItem[];
  availablePhotos?: Array<{ id: string; url: string; caption: string | null }>;
  mechanicNames?: string[];
  smsTemplates?: Array<{ id: string; name: string; trigger: string; message: string }>;
  defaultHourlyRate?: number;
};

const invoiceStatusLabel: Record<string, string> = {
  draft: "Rozpracovaná",
  sent: "Odeslaná",
  paid: "Zaplacená",
  overdue: "Po splatnosti",
};

const statusLabel: Record<WorkOrderStatus, string> = {
  received: "Čekající na příjem",
  diagnosis: "Diagnostika",
  waiting_parts: "Čekající na díly",
  waiting_customer: "Čekající na zákazníka",
  in_progress: "Probíhá",
  done: "Hotovo",
  delivered: "Vydáno",
  odlozeno: "Odloženo",
  pozastaveno: "Pozastaveno",
  zruseno: "Zrušeno",
};

const timelineStatusLabel: Record<WorkOrderStatus, string> = {
  received: "Přijato",
  diagnosis: "Diagnostika",
  waiting_parts: "Čeká na díly",
  waiting_customer: "Čeká na zákazníka",
  in_progress: "V opravě",
  done: "Dokončeno",
  delivered: "Vydáno",
  odlozeno: "Odloženo",
  pozastaveno: "Pozastaveno",
  zruseno: "Zrušeno",
};

const headerStatusClass: Record<WorkOrderStatus, string> = {
  received: "bg-orange-100 text-orange-700",
  diagnosis: "bg-blue-100 text-blue-700",
  waiting_parts: "bg-red-100 text-red-700",
  waiting_customer: "bg-blue-100 text-blue-700",
  in_progress: "bg-blue-100 text-blue-700",
  done: "bg-green-100 text-green-700",
  delivered: "bg-slate-100 text-slate-700",
  odlozeno: "bg-yellow-100 text-yellow-800",
  pozastaveno: "bg-gray-200 text-gray-800",
  zruseno: "bg-rose-100 text-rose-700",
};

const currencyFormatter = new Intl.NumberFormat("cs-CZ", {
  style: "currency",
  currency: "CZK",
  maximumFractionDigits: 0,
});
const detailDateFormatter = new Intl.DateTimeFormat("cs-CZ", {
  day: "numeric",
  month: "numeric",
  year: "numeric",
});

export function WorkOrderDetailContent({
  order,
  customer,
  vehicle,
  initialItems,
  timeline,
  initialNotes,
  smsLogs,
  invoices,
  tenantUserId,
  canAccessFinance = true,
  isVatPayer = false,
  priceListItems = [],
  inventoryItems = [],
  initialInspections = [],
  availablePhotos = [],
  mechanicNames = [],
  smsTemplates = [],
  defaultHourlyRate = 950,
}: WorkOrderDetailContentProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [status, setStatus] = useState<WorkOrderStatus>(order.status);
  const [assignedTo, setAssignedTo] = useState(order.assigned_to ?? "");
  const [showSmsModal, setShowSmsModal] = useState(false);
  const [selectedSmsTemplateId, setSelectedSmsTemplateId] = useState(smsTemplates[0]?.id ?? "");
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editItemType, setEditItemType] = useState<WorkOrderItemRow["item_type"]>("labor");
  const [editItemName, setEditItemName] = useState("");
  const [editItemQuantity, setEditItemQuantity] = useState("1");
  const [editItemUnitPrice, setEditItemUnitPrice] = useState("0");
  const [editItemCostPrice, setEditItemCostPrice] = useState("");
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [items, setItems] = useState<WorkOrderItemRow[]>(initialItems ?? []);
  const [isAddingItem, setIsAddingItem] = useState(false);
  const [newItemType, setNewItemType] = useState<WorkOrderItemRow["item_type"]>("labor");
  const [newItemName, setNewItemName] = useState("");
  const [newItemQuantity, setNewItemQuantity] = useState("1");
  const [newItemUnitPrice, setNewItemUnitPrice] = useState("");
  const [newItemCostPrice, setNewItemCostPrice] = useState("");
  const [selectedInventoryId, setSelectedInventoryId] = useState("");
  const [isEditingDescription, setIsEditingDescription] = useState(false);
  const [editedTitle, setEditedTitle] = useState(order.title ?? "");
  const [editedDescription, setEditedDescription] = useState(order.description ?? "");
  const [isEditingPickup, setIsEditingPickup] = useState(false);
  const [editedPickupScheduledAt, setEditedPickupScheduledAt] = useState(order.pickup_scheduled_at ?? "");
  const [notes, setNotes] = useState<WorkOrderNoteRow[]>(initialNotes ?? []);
  const [newTimelineNote, setNewTimelineNote] = useState("");
  const [showMoreMenu, setShowMoreMenu] = useState(false);

  useEffect(() => {
    setItems(initialItems ?? []);
  }, [initialItems]);
  useEffect(() => {
    setNotes(initialNotes ?? []);
  }, [initialNotes]);
  useEffect(() => {
    const closeMenu = () => setShowMoreMenu(false);
    document.addEventListener("click", closeMenu);
    return () => {
      document.removeEventListener("click", closeMenu);
    };
  }, []);

  const licensePlate = formatLicensePlate(vehicle.license_plate);
  const totalWithoutVat = useMemo(
    () => items.reduce((sum, item) => sum + Number(item.total_price ?? 0), 0),
    [items]
  );
  const vatAmount = isVatPayer ? totalWithoutVat * 0.21 : 0;
  const totalWithVat = totalWithoutVat + vatAmount;
  const laborTotal = useMemo(
    () =>
      items
        .filter((item) => item.item_type === "labor")
        .reduce((sum, item) => sum + Number(item.total_price ?? 0), 0),
    [items]
  );
  const materialTotal = useMemo(
    () =>
      items
        .filter((item) => item.item_type !== "labor")
        .reduce((sum, item) => sum + Number(item.total_price ?? 0), 0),
    [items]
  );
  const partsMarginSummary = useMemo(() => {
    const tracked = items.filter(
      (item) => item.item_type === "part" && item.cost_price !== null && item.cost_price !== undefined
    );
    if (tracked.length === 0) return null;
    const revenue = tracked.reduce((sum, item) => sum + Number(item.total_price ?? 0), 0);
    const cost = tracked.reduce((sum, item) => sum + Number(item.cost_price ?? 0) * Number(item.quantity ?? 1), 0);
    const profit = revenue - cost;
    const pct = revenue > 0 ? Math.round((profit / revenue) * 100) : 0;
    return { profit, pct };
  }, [items]);
  const vehicleDetailLabel = `${vehicle.make ?? "-"} ${vehicle.model ?? ""} ${vehicle.year ?? ""}`.trim();
  const timelineEntries = useMemo(() => {
    const noteLabel: Record<WorkOrderNoteRow["note_type"], string> = {
      internal: "Interní poznámka",
      customer: "Zákazník",
      status_change: "Poznámka",
    };

    const noteEntries = (notes ?? []).map((note) => ({
      id: `note-${note.id}`,
      label: noteLabel[note.note_type] ?? "Poznámka",
      content: note.content,
      createdAt: note.created_at,
      authorName: note.author_name || "Uživatel",
      meta: null as string | null,
    }));

    const filteredStatusLogs = [...(timeline ?? [])]
      .filter((entry) => entry.from_status !== entry.to_status)
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
      .filter((entry, index, arr) => {
        if (index === 0) return true;
        const prev = arr[index - 1];
        if (prev.from_status !== entry.from_status || prev.to_status !== entry.to_status) return true;
        const diffMs = Math.abs(new Date(entry.created_at).getTime() - new Date(prev.created_at).getTime());
        return diffMs >= 60000;
      });

    const statusEntries = filteredStatusLogs.map((entry) => ({
      id: `status-${entry.id}`,
      label: "Změna stavu",
      content: `Změna stavu: ${entry.from_status ? (timelineStatusLabel[entry.from_status] ?? getWorkOrderStatusMeta(entry.from_status).timelineLabel) : "—"} -> ${
        timelineStatusLabel[entry.to_status] ?? getWorkOrderStatusMeta(entry.to_status).timelineLabel
      }`,
      createdAt: entry.created_at,
      authorName: entry.author_name || "Systém",
      meta: null as string | null,
    }));

    const smsEntries = (smsLogs ?? []).map((entry) => ({
      id: `sms-${entry.id}`,
      label: "SMS odesláno zákazníkovi",
      content: "",
      createdAt: entry.created_at,
      authorName: null as string | null,
      meta: entry.status === "sent" ? "doručeno" : entry.status === "failed" ? "selhalo" : entry.status,
    }));

    return [...noteEntries, ...statusEntries, ...smsEntries].sort((a, b) => {
      const aTime = a.createdAt ? new Date(a.createdAt).getTime() : Number.POSITIVE_INFINITY;
      const bTime = b.createdAt ? new Date(b.createdAt).getTime() : Number.POSITIVE_INFINITY;
      return aTime - bTime;
    });
  }, [notes, timeline, smsLogs]);

  const statusBannerAction: Record<
    WorkOrderStatus,
    { label: string; targetStatus: WorkOrderStatus } | null
  > = {
    received: { label: "Převzít vozidlo", targetStatus: "in_progress" },
    diagnosis: { label: "Dokončit opravu", targetStatus: "done" },
    in_progress: { label: "Dokončit opravu", targetStatus: "done" },
    waiting_customer: { label: "Dokončit opravu", targetStatus: "done" },
    waiting_parts: { label: "Díly dorazily", targetStatus: "in_progress" },
    done: { label: "Vydat vozidlo", targetStatus: "delivered" },
    delivered: null,
    odlozeno: { label: "Obnovit zakázku", targetStatus: "in_progress" },
    pozastaveno: { label: "Obnovit zakázku", targetStatus: "in_progress" },
    zruseno: { label: "Obnovit zakázku", targetStatus: "received" },
  };
  const currentBannerAction = statusBannerAction[status];
  const headerOrderNumber = order.order_number ?? "Detail";
  const statusStepperOrder: Array<{
    label: string;
    status: "received" | "diagnosis" | "in_progress" | "waiting_parts" | "waiting_customer" | "done" | "delivered";
  }> = [
    { label: "Přijato", status: "received" },
    { label: "Diagnostika", status: "diagnosis" },
    { label: "V opravě", status: "in_progress" },
    { label: "Čeká na díly", status: "waiting_parts" },
    { label: "Čeká na zákazníka", status: "waiting_customer" },
    { label: "Dokončeno", status: "done" },
    { label: "Vydáno", status: "delivered" },
  ];
  const currentStatusStepIndex = (() => {
    const idx = statusStepperOrder.findIndex((step) => step.status === status);
    return idx >= 0 ? idx : null;
  })();

  const handleAssignMechanic = (nextMechanic: string) => {
    const prev = assignedTo;
    setAssignedTo(nextMechanic);
    startTransition(async () => {
      const result = await updateWorkOrderMechanic(order.id, nextMechanic);
      if (!result.success) {
        setAssignedTo(prev);
        toastError(result.error ?? "Technika se nepodařilo změnit.");
        return;
      }
      toastSuccess(nextMechanic ? `Přiřazen technik: ${nextMechanic}` : "Přiřazení technika bylo odebráno.");
      router.refresh();
    });
  };

  const startEditItem = (item: WorkOrderItemRow) => {
    setEditingItemId(item.id);
    setEditItemType(item.item_type);
    setEditItemName(item.name);
    setEditItemQuantity(String(item.quantity));
    setEditItemUnitPrice(String(item.unit_price ?? 0));
    setEditItemCostPrice(item.cost_price != null ? String(item.cost_price) : "");
  };

  const handleSaveEditedItem = (itemId: string) => {
    startTransition(async () => {
      const result = await updateWorkOrderItem(itemId, order.id, {
        item_type: editItemType,
        name: editItemName,
        quantity: Number(editItemQuantity),
        unit_price: Number(editItemUnitPrice),
        cost_price: editItemCostPrice.trim() !== "" ? Number(editItemCostPrice) : null,
      });
      if (!result.success || !result.data) {
        toastError(result.error ?? "Položku se nepodařilo upravit.");
        return;
      }
      setItems((prev) => prev.map((row) => (row.id === itemId ? (result.data as WorkOrderItemRow) : row)));
      setEditingItemId(null);
      toastSuccess("Položka byla aktualizována.");
      router.refresh();
    });
  };

  const handleSendSmsTemplate = () => {
    if (!selectedSmsTemplateId) {
      toastError("Vyberte prosím SMS šablonu.");
      return;
    }
    startTransition(async () => {
      const result = await sendWorkOrderSmsFromTemplate(order.id, selectedSmsTemplateId);
      if (!result.success) {
        toastError(result.error ?? "SMS se nepodařilo odeslat.");
        return;
      }
      toastSuccess("SMS byla odeslána zákazníkovi.");
      setShowSmsModal(false);
      router.refresh();
    });
  };
  const hasDescription = Boolean(editedTitle.trim() || editedDescription.trim());

  const handleStatusChange = (nextStatus: WorkOrderStatus) => {
    if (nextStatus === status) return;
    const previousStatus = status;
    setStatus(nextStatus);
    startTransition(async () => {
      const result = await updateWorkOrderStatus(order.id, nextStatus);
      if (!result.success) {
        toastError(result.error ?? "Stav se nepodařilo změnit.");
        setStatus(previousStatus);
        return;
      }
      toastSuccess("Stav zakázky byl změněn.");
      router.refresh();
    });
  };

  const handleDeleteOrder = () => {
    startTransition(async () => {
      const result = await deleteWorkOrder(order.id);
      if (!result.success) {
        toastError(result.error ?? "Zakázku se nepodařilo smazat.");
        return;
      }

      setShowDeleteDialog(false);
      toastSuccess("Zakázka byla smazána.");
      router.push("/dashboard/zakazky");
      router.refresh();
    });
  };

  const handleDeleteItem = (itemId: string) => {
    startTransition(async () => {
      const result = await deleteWorkOrderItem(itemId, order.id);
      if (!result.success) {
        toastError(result.error ?? "Položku se nepodařilo smazat.");
        return;
      }

      setItems((prev) => prev.filter((item) => item.id !== itemId));
      toastSuccess("Položka byla smazána.");
      router.refresh();
    });
  };

  const handleAddItem = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    startTransition(async () => {
      const formData = new FormData();
      formData.append("work_order_id", order.id);
      formData.append("item_type", newItemType);
      formData.append("name", newItemName);
      formData.append("quantity", newItemQuantity);
      formData.append("unit_price", newItemUnitPrice || "0");
      if (selectedInventoryId) {
        formData.append("inventory_item_id", selectedInventoryId);
      }
      if (newItemType === "part" && newItemCostPrice.trim() !== "") {
        formData.append("cost_price", newItemCostPrice.trim());
      }

      const result = await addWorkOrderItem(formData);
      if (!result.success || !result.data) {
        toastError(result.error ?? "Položku se nepodařilo přidat.");
        return;
      }

      setItems((prev) => [...prev, result.data as WorkOrderItemRow]);
      setNewItemType("labor");
      setNewItemName("");
      setNewItemQuantity("1");
      setNewItemUnitPrice("");
      setNewItemCostPrice("");
      setSelectedInventoryId("");
      setIsAddingItem(false);
      toastSuccess(selectedInventoryId ? "Položka přidána a odečtena ze skladu." : "Položka byla přidána.");
      router.refresh();
    });
  };

  const handleSaveDescription = () => {
    startTransition(async () => {
      const result = await updateWorkOrderDescription(order.id, editedTitle, editedDescription);
      if (!result.success) {
        toastError(result.error ?? "Popis závady se nepodařilo uložit.");
        return;
      }

      setIsEditingDescription(false);
      toastSuccess("Popis závady byl uložen.");
      router.refresh();
    });
  };
  const handleSavePickupScheduledAt = () => {
    startTransition(async () => {
      const result = await updatePickupScheduledAt(order.id, editedPickupScheduledAt);
      if (!result.success) {
        toastError(result.error ?? "Plánované vyzvednutí se nepodařilo uložit.");
        return;
      }

      setIsEditingPickup(false);
      toastSuccess("Plánované vyzvednutí bylo uloženo.");
      router.refresh();
    });
  };

  const handleSendTimelineNote = () => {
    const content = newTimelineNote.trim();
    if (!content) return;

    startTransition(async () => {
      const formData = new FormData();
      formData.append("work_order_id", order.id);
      formData.append("content", content);
      formData.append("note_type", "internal");

      const result = await addWorkOrderNote(formData);
      if (!result.success || !result.data) {
        toastError(result.error ?? "Poznámku se nepodařilo uložit.");
        return;
      }

      const createdRaw = result.data;
      const created: WorkOrderNoteRow = {
        id: createdRaw.id,
        user_id: createdRaw.user_id,
        content: createdRaw.content,
        note_type: createdRaw.note_type as WorkOrderNoteRow["note_type"],
        created_at: createdRaw.created_at,
        author_name: "Vy",
      };
      setNotes((prev) => [...prev, created]);
      setNewTimelineNote("");
      toastSuccess("Poznámka byla přidána.");
      router.refresh();
    });
  };

  const handleCancelDescription = () => {
    setEditedTitle(order.title ?? "");
    setEditedDescription(order.description ?? "");
    setIsEditingDescription(false);
  };

  return (
    <div className="space-y-6">
      <header className="mb-6 rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-semibold text-slate-900">{headerOrderNumber}</h1>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <Button
              type="button"
              className="bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium px-4 py-2 rounded-lg"
              onClick={() => currentBannerAction && handleStatusChange(currentBannerAction.targetStatus)}
              disabled={isPending || !currentBannerAction}
            >
              {currentBannerAction?.label ?? "Zakázka dokončena"}
            </Button>
            <div className="relative">
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  setShowMoreMenu((prev) => !prev);
                }}
                className="rounded-lg border border-slate-200 bg-white p-2 hover:bg-slate-50"
                aria-label="Další akce"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>
              {showMoreMenu ? (
                <div
                  className="absolute right-0 top-full z-10 mt-1 min-w-[160px] rounded-lg border border-slate-200 bg-white shadow-sm"
                  onClick={(event) => event.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      setShowDeleteDialog(true);
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-sm text-red-600 hover:bg-red-50"
                    disabled={isPending}
                  >
                    <Trash2 className="h-4 w-4" />
                    Smazat zakázku
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        <div className="mt-1 flex items-center gap-1.5 text-sm text-ink-secondary">
          <Car className="h-3.5 w-3.5 text-ink-tertiary" />
          <span>{vehicle.make ?? "-"} {vehicle.model ?? ""} {vehicle.year ?? ""}</span>
          <span className="text-ink-tertiary">·</span>
          <User className="h-3.5 w-3.5 text-ink-tertiary" />
          <Link href={`/dashboard/zakaznici/${customer.id}`} className="text-slate-600 hover:text-brand-600">
            {customer.full_name}
          </Link>
          <span className="text-ink-tertiary">·</span>
          <Calendar className="h-3.5 w-3.5 text-ink-tertiary" />
          <span>Přijato {detailDateFormatter.format(new Date(order.created_at))}</span>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-6 items-start lg:grid-cols-[1fr_380px]">
        <div className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h2 className="font-semibold text-slate-900">Výkaz práce</h2>
            </div>
            <div className="p-5">
              <table className="w-full text-sm">
                <thead className="text-xs text-ink-tertiary uppercase tracking-wide">
                  <tr className="border-b border-slate-100">
                    <th className="px-2 py-2 text-left">Typ</th>
                    <th className="px-2 py-2 text-left">Název</th>
                    <th className="px-2 py-2 text-left">KS</th>
                    <th className="px-2 py-2 text-left">Cena/ks</th>
                    <th className="px-2 py-2 text-left">Celkem</th>
                    <th className="px-2 py-2 text-right" />
                  </tr>
                </thead>
                <tbody>
                  {items.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-2 py-4 text-sm italic text-ink-tertiary">
                        Žádné položky
                      </td>
                    </tr>
                  ) : (
                    items.map((item) => {
                      const isLabor = item.item_type === "labor";
                      const approvedIds = order.approval_approved_item_ids;
                      const hasPartialDecision =
                        order.approval_status === "approved" && Array.isArray(approvedIds);
                      const isItemApproved = hasPartialDecision ? approvedIds.includes(item.id) : null;

                      if (editingItemId === item.id) {
                        return (
                          <tr key={item.id} className="border-b border-slate-100 bg-slate-50/70">
                            <td className="px-2 py-2">
                              <select
                                value={editItemType}
                                onChange={(e) => setEditItemType(e.target.value as WorkOrderItemRow["item_type"])}
                                className="rounded border border-slate-200 bg-white px-2 py-1 text-xs"
                              >
                                <option value="labor">Práce</option>
                                <option value="part">Díl</option>
                              </select>
                            </td>
                            <td className="px-2 py-2">
                              <input
                                type="text"
                                value={editItemName}
                                onChange={(e) => setEditItemName(e.target.value)}
                                className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="px-2 py-2">
                              <input
                                type="number"
                                min="0.1"
                                step="0.1"
                                value={editItemQuantity}
                                onChange={(e) => setEditItemQuantity(e.target.value)}
                                className="w-16 rounded border border-slate-200 bg-white px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="px-2 py-2">
                              <input
                                type="number"
                                min="0"
                                step="1"
                                value={editItemUnitPrice}
                                onChange={(e) => setEditItemUnitPrice(e.target.value)}
                                className="w-24 rounded border border-slate-200 bg-white px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="px-2 py-2 text-xs font-medium text-slate-700">
                              {currencyFormatter.format(
                                (Number(editItemQuantity) || 0) * (Number(editItemUnitPrice) || 0)
                              )}
                            </td>
                            <td className="px-2 py-2 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => handleSaveEditedItem(item.id)}
                                disabled={isPending}
                                className="mr-1 rounded bg-brand-600 px-2 py-1 text-xs font-medium text-white hover:bg-brand-700"
                              >
                                Uložit
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingItemId(null)}
                                className="rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
                              >
                                Zrušit
                              </button>
                            </td>
                          </tr>
                        );
                      }

                      return (
                        <tr
                          key={item.id}
                          className={`border-b border-slate-100 last:border-b-0 ${
                            isItemApproved === false ? "bg-rose-50/50 opacity-70" : ""
                          }`}
                        >
                          <td className="px-2 py-2">
                            <span
                              className={`text-xs px-2 py-0.5 rounded-full ${
                                isLabor ? "bg-blue-50 text-blue-700" : "bg-slate-100 text-slate-600"
                              }`}
                            >
                              {isLabor ? "Práce" : "Díl"}
                            </span>
                          </td>
                          <td className="px-2 py-2 text-slate-900">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={isItemApproved === false ? "line-through text-slate-500" : ""}>
                                {item.name}
                              </span>
                              {isItemApproved === true ? (
                                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                                  Schváleno
                                </span>
                              ) : isItemApproved === false ? (
                                <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                                  Neschváleno zákazníkem
                                </span>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-2 py-2 text-slate-600">{item.quantity}</td>
                          <td className="px-2 py-2 text-slate-900">
                            {currencyFormatter.format(Number(item.unit_price ?? 0))}
                          </td>
                          <td className="px-2 py-2 text-slate-900">
                            {currencyFormatter.format(Number(item.total_price ?? 0))}
                          </td>
                          <td className="px-2 py-2 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => startEditItem(item)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-tertiary hover:bg-slate-100 hover:text-slate-700"
                              disabled={isPending}
                              aria-label="Upravit položku"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteItem(item.id)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-tertiary hover:bg-red-50 hover:text-red-600"
                              disabled={isPending}
                              aria-label="Smazat položku"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>

              <div className="border-t border-slate-100 pt-4 mt-2">
                {!isAddingItem ? (
                  <button
                    type="button"
                    onClick={() => setIsAddingItem(true)}
                    className="w-full rounded-lg border border-slate-200 bg-white py-2 text-center text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    + Přidat položku
                  </button>
                ) : (
                  <form onSubmit={handleAddItem} className="space-y-3 rounded-lg border border-slate-200 p-4">
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
                      <select
                        value={newItemType}
                        onChange={(event) => setNewItemType(event.target.value as WorkOrderItemRow["item_type"])}
                        className="rounded-md border border-slate-200 px-3 py-2 text-sm text-slate-700"
                      >
                        <option value="labor">Práce</option>
                        <option value="part">Díl</option>
                      </select>
                      <input
                        type="text"
                        value={newItemName}
                        onChange={(event) => setNewItemName(event.target.value)}
                        placeholder="Název položky"
                        className="rounded-md border border-slate-200 px-3 py-2 text-sm text-slate-700"
                        required
                      />
                      <input
                        type="number"
                        min="0.1"
                        step="0.1"
                        value={newItemQuantity}
                        onChange={(event) => setNewItemQuantity(event.target.value)}
                        placeholder="Množství (např. 1.5)"
                        className="rounded-md border border-slate-200 px-3 py-2 text-sm text-slate-700"
                        required
                      />
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={newItemUnitPrice}
                        onChange={(event) => setNewItemUnitPrice(event.target.value)}
                        placeholder="Cena/ks"
                        className="rounded-md border border-slate-200 px-3 py-2 text-sm text-slate-700"
                        required
                      />
                    </div>
                    <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-ink-secondary">
                        Zadejte položku ručně, z ceníku nebo ze skladu:
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {inventoryItems.length > 0 ? (
                          <select
                            value={selectedInventoryId}
                            onChange={(event) => {
                              const pickedId = event.target.value;
                              setSelectedInventoryId(pickedId);
                              const found = inventoryItems.find((inv) => inv.id === pickedId);
                              if (found) {
                                setNewItemType("part");
                                setNewItemName(found.name);
                                setNewItemUnitPrice(String(found.sale_price));
                                setNewItemCostPrice(String(found.purchase_price));
                              }
                            }}
                            className="h-8 max-w-[230px] rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
                          >
                            <option value="">Vybrat díl ze skladu...</option>
                            {inventoryItems.map((inv) => (
                              <option key={inv.id} value={inv.id}>
                                {inv.name} ({inv.quantity} {inv.unit} · {inv.sale_price} Kč)
                              </option>
                            ))}
                          </select>
                        ) : null}
                        <PriceListPicker
                          items={priceListItems}
                          buttonLabel="Vybrat z ceníku"
                          onSelect={(picked) => {
                            setSelectedInventoryId("");
                            setNewItemType(picked.item_type);
                            setNewItemName(picked.name);
                            setNewItemUnitPrice(String(picked.default_price));
                          }}
                        />
                      </div>
                    </div>
                    {newItemType === "part" ? (
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="text-xs text-ink-secondary">
                          Nákupní cena/ks (interní pro marži):
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={newItemCostPrice}
                          onChange={(event) => setNewItemCostPrice(event.target.value)}
                          placeholder="Volitelné (Kč)"
                          className="h-8 w-36 rounded-md border border-slate-200 px-2.5 text-xs text-slate-700"
                        />
                        {selectedInventoryId ? (
                          <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-medium text-brand-700">
                            Automaticky se odečte ze skladu
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                    <div className="flex items-center gap-2">
                      <Button type="submit" className="bg-brand-600 text-white hover:bg-brand-700" disabled={isPending}>
                        Uložit položku
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setIsAddingItem(false)}
                        disabled={isPending}
                      >
                        Zrušit
                      </Button>
                    </div>
                  </form>
                )}
              </div>

              <div className="mt-4 rounded-lg bg-slate-50 p-4 space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-ink-secondary">Práce celkem</span>
                  <span className="text-slate-900">{currencyFormatter.format(laborTotal)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-ink-secondary">Materiál celkem</span>
                  <span className="text-slate-900">{currencyFormatter.format(materialTotal)}</span>
                </div>
                {partsMarginSummary ? (
                  <div className="flex justify-between text-xs">
                    <span className="text-ink-tertiary">Interní marže na dílech (zákazník nevidí)</span>
                    <span className="font-semibold text-emerald-700">
                      {currencyFormatter.format(partsMarginSummary.profit)} ({partsMarginSummary.pct} %)
                    </span>
                  </div>
                ) : null}
                {isVatPayer ? (
                  <>
                    <div className="flex justify-between text-sm">
                      <span className="text-ink-secondary">Celkem bez DPH</span>
                      <span className="text-slate-900">{currencyFormatter.format(totalWithoutVat)}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-ink-secondary">DPH 21 %</span>
                      <span className="text-slate-900">{currencyFormatter.format(vatAmount)}</span>
                    </div>
                  </>
                ) : null}
                <div className="mt-1 border-t border-slate-200 pt-3">
                  <div className="flex justify-between text-base font-semibold">
                    <span className="text-slate-900">{isVatPayer ? "Celkem s DPH" : "Celkem k úhradě"}</span>
                    <span className="text-slate-900">{currencyFormatter.format(totalWithVat)}</span>
                  </div>
                  {!isVatPayer ? (
                    <p className="mt-0.5 text-right text-xs text-ink-tertiary">Neplátce DPH</p>
                  ) : null}
                </div>
              </div>
            </div>
          </div>

          <WorkOrderDvi
            workOrderId={order.id}
            tenantUserId={tenantUserId}
            initialItems={initialInspections}
            availablePhotos={availablePhotos}
            onWorkOrderItemAdded={(created) => setItems((prev) => [...prev, created])}
          />

          <WorkOrderPhotos workOrderId={order.id} tenantUserId={tenantUserId} />

          <VehicleIntakeInspection
            workOrderId={order.id}
            initialMarkers={order.intake_damage_markers ?? []}
            initialFuelLevel={order.intake_fuel_level ?? null}
            initialMileage={order.intake_mileage ?? null}
            vehicleMileage={vehicle.mileage}
            initialSignatureDataUrl={order.customer_signature_data_url ?? null}
            initialSignedAt={order.customer_signed_at ?? null}
          />

          <div className="rounded-lg border border-slate-200 bg-white">
            <div className="p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-semibold text-slate-900">Záznamy</h3>
              </div>
              <div className="flex min-h-[320px] flex-col">
                <div className="flex-1 space-y-3">
                  {timelineEntries.length === 0 ? (
                    <p className="text-sm text-ink-secondary">Zatím bez záznamů komunikace a historie.</p>
                  ) : (
                    timelineEntries.map((entry) => (
                      <div key={entry.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                        <p className="text-xs uppercase tracking-wide text-ink-tertiary">{entry.label}</p>
                        {entry.content ? <p className="mt-1 text-sm text-slate-700">{entry.content}</p> : null}
                        {entry.meta ? <p className="mt-1 text-xs text-ink-secondary">Stav: {entry.meta}</p> : null}
                        {entry.authorName ? <p className="mt-1 text-xs text-ink-secondary">Autor: {entry.authorName}</p> : null}
                        {entry.createdAt ? (
                          <p className="mt-1 text-xs text-ink-tertiary">
                            {detailDateFormatter.format(new Date(entry.createdAt))}
                          </p>
                        ) : null}
                      </div>
                    ))
                  )}
                </div>
                <div className="mt-4 border-t border-slate-100 pt-3">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newTimelineNote}
                      onChange={(event) => setNewTimelineNote(event.target.value)}
                      placeholder="Napsat zprávu do timeline..."
                      className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-700 focus:border-brand-500 focus:outline-none"
                    />
                    <VoiceInputButton
                      compact
                      disabled={isPending}
                      onTranscript={(spoken) =>
                        setNewTimelineNote((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken))
                      }
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleSendTimelineNote}
                      disabled={isPending || !newTimelineNote.trim()}
                    >
                      Odeslat
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </div>

        </div>

        <aside className="space-y-4">
          <WorkOrderTimer
            workOrderId={order.id}
            initialIsRunning={Boolean(order.timer_is_running)}
            initialStartedAt={order.timer_started_at ?? null}
            initialTotalSeconds={Number(order.timer_total_seconds ?? 0)}
            defaultHourlyRate={defaultHourlyRate}
            variant="full"
          />

          <CustomerPortalCard
            workOrderId={order.id}
            orderNumber={order.order_number}
            vehiclePlate={licensePlate}
            customerName={customer.full_name}
            customerPhone={customer.phone}
            customerEmail={customer.email}
            initialToken={order.public_token ?? null}
            initialApprovalStatus={order.approval_status ?? "not_required"}
            approvalRequestedAt={order.approval_requested_at ?? null}
            approvalRespondedAt={order.approval_responded_at ?? null}
            approvalCustomerNote={order.approval_customer_note ?? null}
          />

          <div className="rounded-lg border border-slate-200 bg-white">
            <div className="p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-semibold text-slate-900">Popis závady</h3>
                <button
                  type="button"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-tertiary hover:bg-slate-100 hover:text-slate-600"
                  onClick={() => setIsEditingDescription(true)}
                  aria-label="Upravit popis závady"
                >
                  <Pencil className="h-4 w-4" />
                </button>
              </div>
              {isEditingDescription ? (
                <div className="space-y-3">
                  <input
                    type="text"
                    value={editedTitle}
                    onChange={(event) => setEditedTitle(event.target.value)}
                    placeholder="Nadpis závady"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700"
                  />
                  <textarea
                    value={editedDescription}
                    onChange={(event) => setEditedDescription(event.target.value)}
                    placeholder="Popis závady"
                    rows={4}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        onClick={handleSaveDescription}
                        className="bg-brand-600 text-white hover:bg-brand-700"
                      >
                        Uložit
                      </Button>
                      <Button type="button" variant="outline" onClick={handleCancelDescription}>
                        Zrušit
                      </Button>
                    </div>
                    <VoiceInputButton
                      disabled={isPending}
                      onTranscript={(spoken) =>
                        setEditedDescription((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken))
                      }
                    />
                  </div>
                </div>
              ) : hasDescription ? (
                <div>
                  {editedTitle.trim() ? <p className="text-sm font-medium text-slate-900">{editedTitle}</p> : null}
                  {editedDescription.trim() ? <p className="mt-1 text-sm text-ink-secondary">{editedDescription}</p> : null}
                </div>
              ) : (
                <p className="text-sm text-ink-tertiary">Bez popisu</p>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white">
            <div className="p-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-medium text-slate-900">Stav zakázky</h3>
                <span className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${headerStatusClass[status]}`}>
                  {statusLabel[status]}
                </span>
              </div>

              <div className="mt-3">
                <p className="mb-1 text-[10px] uppercase tracking-wide text-ink-tertiary">ZMĚNIT STAV</p>
                <div>
                  {statusStepperOrder.map((step, index) => {
                    const isCompleted = currentStatusStepIndex != null && currentStatusStepIndex > index;
                    const isActive = currentStatusStepIndex === index;
                    const isFuture = !isCompleted && !isActive;

                    return (
                      <button
                        key={step.status}
                        type="button"
                        onClick={() => !isActive && handleStatusChange(step.status)}
                        disabled={isActive || isPending}
                        className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left ${
                          isActive ? "cursor-default bg-brand-50" : "cursor-pointer"
                        }`}
                      >
                        <span
                          className={`h-2.5 w-2.5 rounded-full ${
                            isCompleted
                              ? "bg-green-600"
                              : isActive
                                ? "bg-brand-600 ring-2 ring-brand-100"
                                : isFuture
                                  ? "border border-slate-300 bg-white"
                                  : "border border-slate-300 bg-white"
                          }`}
                        />
                        <span
                          className={`text-[13px] ${
                            isCompleted
                              ? "text-ink-tertiary"
                              : isActive
                                ? "font-medium text-brand-600"
                                : "text-slate-600"
                          }`}
                        >
                          {step.label}
                        </span>
                        {isCompleted ? <CheckIcon className="ml-auto h-3 w-3 text-green-600" /> : null}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-slate-100 my-2" />

              <div>
                <p className="mb-1 text-[10px] uppercase tracking-wide text-ink-tertiary">OSTATNÍ</p>
                <div>
                  {[
                    { label: "Odloženo", status: "odlozeno" },
                    { label: "Pozastaveno", status: "pozastaveno" },
                    { label: "Zrušeno", status: "zruseno" },
                  ].map((item) => {
                    const isCurrent = status === item.status;
                    return (
                      <button
                        key={item.status}
                        type="button"
                        onClick={() => handleStatusChange(item.status as WorkOrderStatus)}
                        disabled={isPending}
                        className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left ${
                          isCurrent ? "bg-amber-50" : "cursor-pointer"
                        }`}
                      >
                        <span className="h-2.5 w-2.5 rounded-full border border-slate-300 bg-white" />
                        <span className={`text-[13px] ${isCurrent ? "text-amber-700" : "text-ink-secondary"}`}>
                          {item.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white">
            <div className="p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-semibold text-slate-900">Detaily zakázky</h3>
              </div>
              <div className="space-y-2">
                <div className="flex items-center gap-2.5 text-sm text-slate-600">
                  <User className="h-4 w-4 text-ink-tertiary flex-shrink-0" />
                  <Link
                    href={`/dashboard/zakaznici/${customer.id}`}
                    className="text-sm font-medium text-slate-900 hover:text-brand-600 hover:underline"
                  >
                    {customer.full_name}
                  </Link>
                </div>
                <div className="flex items-center gap-2.5 text-sm text-slate-600">
                  <Phone className="h-4 w-4 text-ink-tertiary flex-shrink-0" />
                  {customer.phone ? (
                    <a href={`tel:${customer.phone}`} className="text-sm text-slate-600">
                      {customer.phone}
                    </a>
                  ) : (
                    <span>—</span>
                  )}
                </div>
                <div className="flex items-center gap-2.5 text-sm text-slate-600">
                  <Mail className="h-4 w-4 text-ink-tertiary flex-shrink-0" />
                  <span>{customer.email ?? "—"}</span>
                </div>
              </div>
            </div>

            <div className="border-t border-slate-100 p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-semibold text-slate-900">Vozidlo</h3>
              </div>
              <div className="space-y-2">
                <div className="flex items-center gap-2.5 text-sm text-slate-600">
                  <Car className="h-4 w-4 text-ink-tertiary flex-shrink-0" />
                  <Link
                    href={`/dashboard/vozidla/${vehicle.id}`}
                    className="text-sm font-medium text-slate-900 hover:text-brand-600 hover:underline"
                  >
                    {vehicleDetailLabel}
                  </Link>
                </div>
                <div className="flex items-center gap-2.5 text-sm text-slate-600">
                  <Tag className="h-4 w-4 text-ink-tertiary flex-shrink-0" />
                  <span className="text-sm text-slate-600">{licensePlate}</span>
                </div>
                <div className="flex items-center gap-2.5 text-sm text-slate-600">
                  <Gauge className="h-4 w-4 text-ink-tertiary flex-shrink-0" />
                  <span>{vehicle.mileage != null ? `${vehicle.mileage} km` : "—"}</span>
                </div>
              </div>
            </div>

            <div className="border-t border-slate-100 p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-semibold text-slate-900">Termíny a přidělení</h3>
              </div>
              <div className="space-y-2">
                <div className="flex items-center gap-2.5 text-sm text-slate-600">
                  <Calendar className="h-4 w-4 text-ink-tertiary flex-shrink-0" />
                  <span>
                    <span className="text-ink-tertiary text-xs">Přijato</span>{" "}
                    {detailDateFormatter.format(new Date(order.scheduled_date ?? order.created_at))}
                  </span>
                </div>
                <div className="flex items-start justify-between gap-2.5 text-sm text-slate-600">
                  <div className="flex items-center gap-2.5">
                    <CalendarCheck className="h-4 w-4 text-ink-tertiary flex-shrink-0" />
                    {isEditingPickup ? (
                      <div className="flex items-center gap-2">
                        <span className="text-ink-tertiary text-xs">Plánované vyzvednutí</span>
                        <input
                          type="date"
                          value={editedPickupScheduledAt}
                          onChange={(event) => setEditedPickupScheduledAt(event.target.value)}
                          className="rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-700"
                        />
                        <button
                          type="button"
                          onClick={handleSavePickupScheduledAt}
                          className="rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          disabled={isPending}
                        >
                          Uložit
                        </button>
                      </div>
                    ) : (
                      <span>
                        <span className="text-ink-tertiary text-xs">Plánované vyzvednutí</span>{" "}
                        {order.pickup_scheduled_at ? detailDateFormatter.format(new Date(order.pickup_scheduled_at)) : "—"}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-ink-tertiary hover:bg-slate-100 hover:text-slate-600"
                    onClick={() => {
                      const rawPickup = order.pickup_scheduled_at ?? "";
                      const dateOnly = rawPickup.length >= 10 ? rawPickup.slice(0, 10) : rawPickup;
                      setEditedPickupScheduledAt(dateOnly);
                      setIsEditingPickup((prev) => !prev);
                    }}
                    aria-label="Upravit plánované vyzvednutí"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2.5 text-sm text-slate-600">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <UserCheck className="h-4 w-4 text-ink-tertiary flex-shrink-0" />
                    <span className="text-ink-tertiary text-xs">Technik</span>
                  </div>
                  <select
                    value={assignedTo}
                    onChange={(event) => handleAssignMechanic(event.target.value)}
                    disabled={isPending}
                    className="h-7 max-w-[190px] rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-700 focus:border-brand-500 focus:outline-none"
                    aria-label="Přiřadit technika"
                  >
                    <option value="">Nepřiřazeno</option>
                    {Array.from(new Set([...mechanicNames, ...(assignedTo ? [assignedTo] : [])])).map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white">
            <div className="p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-semibold text-slate-900">Finance a doklady</h3>
              </div>
              {invoices.length === 0 ? (
                <p className="text-sm text-ink-tertiary">Zatím bez faktur.</p>
              ) : (
                <div className="space-y-2">
                  {invoices.map((invoice) => (
                    <div key={invoice.id} className="rounded-md border border-slate-100 p-3">
                      <p className="text-sm font-medium text-slate-900">
                        {invoice.invoice_number ?? `Faktura ${invoice.id.slice(0, 8)}`}
                      </p>
                      <p className="mt-1 text-xs text-ink-secondary">
                        {invoice.issue_date ? detailDateFormatter.format(new Date(invoice.issue_date)) : "Bez data"} ·{" "}
                        {invoiceStatusLabel[invoice.status] ?? invoice.status}
                      </p>
                      <p className="mt-1 text-sm text-slate-700">{currencyFormatter.format(Number(invoice.total ?? 0))}</p>
                    </div>
                  ))}
                </div>
              )}
              {canAccessFinance ? (
                invoices.length > 0 ? (
                  <Link
                    href={`/dashboard/faktury/${invoices[0].id}`}
                    className="text-sm text-brand-600 hover:text-brand-700 font-medium mt-3 block"
                  >
                    Zobrazit fakturu {invoices[0].invoice_number ?? ""}
                  </Link>
                ) : order.status === "done" || order.status === "delivered" ? (
                  <button
                    type="button"
                    className="text-sm text-brand-600 hover:text-brand-700 font-medium mt-3 block"
                    onClick={() => router.push(`/dashboard/faktury/new?work_order_id=${order.id}`)}
                  >
                    + Vystavit fakturu
                  </button>
                ) : (
                  <p className="mt-3 text-sm text-ink-tertiary">Fakturu lze vystavit po dokončení zakázky.</p>
                )
              ) : null}
              {SMS_FEATURE_ENABLED ? (
                <button
                  type="button"
                  onClick={() => {
                    if (!customer.phone) {
                      toastError("Zákazník nemá vyplněné telefonní číslo.");
                      return;
                    }
                    if (!selectedSmsTemplateId && smsTemplates.length > 0) {
                      setSelectedSmsTemplateId(smsTemplates[0].id);
                    }
                    setShowSmsModal(true);
                  }}
                  disabled={isPending}
                  className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <MessageSquare className="h-4 w-4" />
                  Poslat SMS zákazníkovi
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    const digits = (customer.phone ?? "").replace(/[^\d]/g, "");
                    const waPhone =
                      digits.length === 9 ? `420${digits}` : digits.startsWith("00") ? digits.slice(2) : digits;
                    if (!waPhone) {
                      toastError("Zákazník nemá vyplněné telefonní číslo.");
                      return;
                    }
                    const currentLabel = statusLabel[status] ?? status;
                    const text = `Dobrý den, píšeme z autoservisu ohledně zakázky ${
                      order.order_number ?? ""
                    } (${licensePlate}). Aktuální stav: ${currentLabel}.`;
                    window.open(
                      `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`,
                      "_blank",
                      "noopener,noreferrer"
                    );
                  }}
                  disabled={isPending}
                  className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/60 py-2 text-sm font-medium text-emerald-800 hover:bg-emerald-100/70 disabled:opacity-50"
                >
                  <MessageSquare className="h-4 w-4" />
                  Napsat přes WhatsApp
                </button>
              )}
            </div>
          </div>

        </aside>
      </div>

      <FormModal
        title="Poslat SMS zákazníkovi"
        isOpen={showSmsModal}
        onClose={() => setShowSmsModal(false)}
      >
        <div className="space-y-4">
          <p className="text-xs text-ink-secondary">
            Příjemce: <span className="font-semibold text-slate-800">{customer.full_name}</span> ({customer.phone ?? "bez telefonu"})
          </p>
          {smsTemplates.length === 0 ? (
            <p className="text-sm text-ink-secondary">
              Nemáte aktivní žádné SMS šablony. Nastavte je v{" "}
              <Link href="/dashboard/nastaveni/sms" className="text-brand-600 underline">
                Nastavení SMS
              </Link>
              .
            </p>
          ) : (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Vyberte šablonu</label>
                <select
                  value={selectedSmsTemplateId}
                  onChange={(e) => setSelectedSmsTemplateId(e.target.value)}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                >
                  {smsTemplates.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                <p className="mb-1 font-medium text-slate-500">Náhled šablony:</p>
                <p className="whitespace-pre-wrap">
                  {smsTemplates.find((t) => t.id === selectedSmsTemplateId)?.message ?? ""}
                </p>
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setShowSmsModal(false)}>
                  Zrušit
                </Button>
                <Button
                  type="button"
                  onClick={handleSendSmsTemplate}
                  disabled={isPending || !selectedSmsTemplateId}
                  className="bg-brand-600 text-white hover:bg-brand-700"
                >
                  Odeslat SMS
                </Button>
              </div>
            </>
          )}
        </div>
      </FormModal>

      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Smazat zakázku?</AlertDialogTitle>
            <AlertDialogDescription>
              Tato akce je nevratná. Zakázka bude trvale odstraněna.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>Zrušit</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteOrder}
              disabled={isPending}
              className="bg-red-600 text-white hover:bg-red-700"
            >
              Smazat zakázku
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
