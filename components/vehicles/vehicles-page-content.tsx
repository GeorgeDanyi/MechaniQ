"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Car, ChevronDown, ChevronUp, MoreHorizontal, Plus, Search } from "lucide-react";
import { deleteVehicle } from "@/app/actions/vehicles";
import { VehicleForm, type VehicleCustomerOption, type VehicleFormValues } from "@/components/vehicles/vehicle-form";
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
import { formatLicensePlate, getStkStatus } from "@/lib/vehicle-format";
import { toastError, toastSuccess } from "@/lib/toast";

export type VehicleListRow = {
  id: string;
  customer_id: string;
  license_plate: string;
  make: string;
  model: string;
  make_model: string;
  vin: string | null;
  year: number | null;
  mileage: number | null;
  oil_change_km: number | null;
  oil_change_date: string | null;
  tyre_change_month: number | null;
  current_tyre_type: string | null;
  fuel_type: string | null;
  engine_volume: number | null;
  engine_power_kw: number | null;
  color: string | null;
  orv_number: string | null;
  notes: string | null;
  owner_name: string;
  repairs_count: number;
  stk_due_date: string | null;
};

type VehiclesPageContentProps = {
  vehicles: VehicleListRow[];
  customers: VehicleCustomerOption[];
  initialCustomerId?: string;
};

type SortKey = "license_plate" | "make_model" | "owner_name" | "year" | "stk_due_date" | "repairs_count";
type SortDirection = "asc" | "desc";
type StkFilter = "all" | "valid" | "expiring" | "expired" | "missing";
const PAGE_SIZE = 10;

const stkFilterOptions: Array<{ key: StkFilter; label: string }> = [
  { key: "all", label: "Všechny" },
  { key: "valid", label: "Platná" },
  { key: "expiring", label: "Brzy vyprší" },
  { key: "expired", label: "Propadlá" },
  { key: "missing", label: "Nezadáno" },
];

export function VehiclesPageContent({
  vehicles,
  customers,
  initialCustomerId,
}: VehiclesPageContentProps) {
  const router = useRouter();
  const [vehicleRows, setVehicleRows] = useState(vehicles);
  const [isPending, startTransition] = useTransition();
  const [isCreateOpen, setCreateOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [stkFilter, setStkFilter] = useState<StkFilter>("all");
  const [isStkFilterOpen, setStkFilterOpen] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [openMenuVehicleId, setOpenMenuVehicleId] = useState<string | null>(null);
  const [editingVehicle, setEditingVehicle] = useState<Partial<VehicleFormValues> | null>(null);
  const [deleteTargetVehicle, setDeleteTargetVehicle] = useState<VehicleListRow | null>(null);
  const stkFilterRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (stkFilterRef.current && !stkFilterRef.current.contains(event.target as Node)) {
        setStkFilterOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  useEffect(() => {
    const handleOutsideClick = () => setOpenMenuVehicleId(null);
    window.addEventListener("click", handleOutsideClick);
    return () => {
      window.removeEventListener("click", handleOutsideClick);
    };
  }, []);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, stkFilter]);

  useEffect(() => {
    setVehicleRows(vehicles);
  }, [vehicles]);

  const filteredVehicles = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const compactTerm = term.replace(/\s/g, "");

    return vehicleRows.filter((vehicle) => {
      const plate = formatLicensePlate(vehicle.license_plate).toLowerCase();
      const compactPlate = plate.replace(/\s/g, "");
      const makeModel = vehicle.make_model.toLowerCase();
      const ownerName = vehicle.owner_name.toLowerCase();
      const matchesSearch =
        !term ||
        plate.includes(term) ||
        compactPlate.includes(compactTerm) ||
        makeModel.includes(term) ||
        ownerName.includes(term);

      const stkStatus = getStkStatus(vehicle.stk_due_date).status;
      const matchesStkFilter = stkFilter === "all" || stkStatus === stkFilter;

      return matchesSearch && matchesStkFilter;
    });
  }, [searchTerm, stkFilter, vehicleRows]);

  const sortedVehicles = useMemo(() => {
    if (!sortKey || !sortDirection) return filteredVehicles;

    const sorted = [...filteredVehicles];
    sorted.sort((left, right) => {
      if (sortKey === "stk_due_date") {
        const leftDate = left.stk_due_date ? new Date(left.stk_due_date).getTime() : null;
        const rightDate = right.stk_due_date ? new Date(right.stk_due_date).getTime() : null;

        if (leftDate === null && rightDate === null) return 0;
        if (leftDate === null) return 1;
        if (rightDate === null) return -1;

        return sortDirection === "asc" ? leftDate - rightDate : rightDate - leftDate;
      }

      let compare = 0;
      if (sortKey === "license_plate") {
        compare = formatLicensePlate(left.license_plate).localeCompare(formatLicensePlate(right.license_plate), "cs", { sensitivity: "base" });
      } else if (sortKey === "make_model") {
        compare = left.make_model.localeCompare(right.make_model, "cs", { sensitivity: "base" });
      } else if (sortKey === "owner_name") {
        compare = left.owner_name.localeCompare(right.owner_name, "cs", { sensitivity: "base" });
      } else if (sortKey === "year") {
        const leftYear = left.year;
        const rightYear = right.year;
        if (leftYear === null && rightYear === null) compare = 0;
        else if (leftYear === null) compare = 1;
        else if (rightYear === null) compare = -1;
        else compare = leftYear - rightYear;
      } else {
        compare = left.repairs_count - right.repairs_count;
      }

      return sortDirection === "asc" ? compare : -compare;
    });

    return sorted;
  }, [filteredVehicles, sortDirection, sortKey]);

  const toggleSort = (key: SortKey) => {
    if (sortKey !== key) {
      setSortKey(key);
      setSortDirection("asc");
      return;
    }

    if (sortDirection === "asc") {
      setSortDirection("desc");
      return;
    }

    if (sortDirection === "desc") {
      setSortKey(null);
      setSortDirection(null);
      return;
    }

    setSortDirection("asc");
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key || !sortDirection) return null;
    return sortDirection === "asc" ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />;
  };
  const selectedStkFilterLabel = stkFilterOptions.find((option) => option.key === stkFilter)?.label ?? "Všechny";
  const totalVehicles = sortedVehicles.length;
  const totalPages = Math.max(1, Math.ceil(totalVehicles / PAGE_SIZE));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedVehicles = useMemo(() => {
    const offset = (currentPage - 1) * PAGE_SIZE;
    return sortedVehicles.slice(offset, offset + PAGE_SIZE);
  }, [currentPage, sortedVehicles]);

  const firstVisible = totalVehicles === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const lastVisible = totalVehicles === 0 ? 0 : Math.min(currentPage * PAGE_SIZE, totalVehicles);
  const pages = useMemo(() => Array.from({ length: totalPages }, (_, index) => index + 1), [totalPages]);
  const handleDeleteVehicle = () => {
    if (!deleteTargetVehicle) return;

    startTransition(async () => {
      const result = await deleteVehicle(deleteTargetVehicle.id);
      if (!result.success) {
        toastError(result.error ?? "Vozidlo se nepodařilo smazat.");
        return;
      }

      setVehicleRows((prev) => prev.filter((vehicle) => vehicle.id !== deleteTargetVehicle.id));
      setDeleteTargetVehicle(null);
      toastSuccess("Vozidlo bylo smazáno.");
    });
  };

  return (
    <section className="space-y-5">
      <div className="flex items-center gap-3">
        <div className="relative w-full max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-tertiary" />
          <input
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Hledat podle SPZ, značky nebo modelu..."
            className="w-full rounded-lg border border-gray-200 bg-white px-4 py-3 pl-10 text-sm"
          />
        </div>

        <div className="relative" ref={stkFilterRef}>
          <button
            type="button"
            onClick={() => setStkFilterOpen((prev) => !prev)}
            className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm text-slate-600 shadow-sm transition-colors hover:bg-slate-50"
          >
            {selectedStkFilterLabel}
            <ChevronDown className="h-4 w-4 text-ink-tertiary" />
          </button>
          {isStkFilterOpen ? (
            <div className="absolute right-0 top-full z-50 mt-2 min-w-[180px] rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
              {stkFilterOptions.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => {
                    setStkFilter(option.key);
                    setStkFilterOpen(false);
                  }}
                  className={`w-full px-4 py-2 text-left text-sm hover:bg-slate-50 ${
                    stkFilter === option.key ? "font-medium text-brand-600" : "text-slate-700"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <button
          type="button"
          className="btn-primary touch-target ml-auto inline-flex shrink-0 items-center gap-2"
          onClick={() => {
            setEditingVehicle(null);
            setCreateOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          <span>Přidat vozidlo</span>
        </button>
      </div>

      {filteredVehicles.length === 0 ? (
        <div className="card flex flex-col items-center justify-center py-16 text-center">
          <Car className="mb-4 h-12 w-12 text-ink-tertiary" />
          <p className="text-base font-medium text-ink-secondary">Žádná vozidla neodpovídají hledání</p>
        </div>
      ) : (
        <>
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-ink-secondary">
                  <tr>
                    <th className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleSort("license_plate")}
                        className="inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-ink-secondary"
                      >
                        SPZ
                        {renderSortIcon("license_plate")}
                      </button>
                    </th>
                    <th className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleSort("make_model")}
                        className="inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-ink-secondary"
                      >
                        Vozidlo
                        {renderSortIcon("make_model")}
                      </button>
                    </th>
                    <th className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleSort("owner_name")}
                        className="inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-ink-secondary"
                      >
                        Majitel
                        {renderSortIcon("owner_name")}
                      </button>
                    </th>
                    <th className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleSort("year")}
                        className="inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-ink-secondary"
                      >
                        Rok výroby
                        {renderSortIcon("year")}
                      </button>
                    </th>
                    <th className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleSort("stk_due_date")}
                        className="inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-ink-secondary"
                      >
                        STK
                        {renderSortIcon("stk_due_date")}
                      </button>
                    </th>
                    <th className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleSort("repairs_count")}
                        className="inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-ink-secondary"
                      >
                        Zakázky
                        {renderSortIcon("repairs_count")}
                      </button>
                    </th>
                    <th className="px-4 py-3">Akce</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedVehicles.map((vehicle) => {
                    const stkStatus = getStkStatus(vehicle.stk_due_date);
                    return (
                      <tr
                        key={vehicle.id}
                        onClick={() => router.push(`/dashboard/vozidla/${vehicle.id}`)}
                        className="cursor-pointer border-b border-slate-100 text-slate-700 hover:bg-slate-50"
                      >
                        <td className="px-4 py-4 font-semibold tracking-wider text-slate-900">
                          {formatLicensePlate(vehicle.license_plate)}
                        </td>
                        <td className="px-4 py-4">{vehicle.make_model}</td>
                        <td className="px-4 py-4">
                          <Link
                            href={`/dashboard/zakaznici/${vehicle.customer_id}`}
                            onClick={(event) => event.stopPropagation()}
                            className="hover:text-brand-600 hover:underline"
                          >
                            {vehicle.owner_name}
                          </Link>
                        </td>
                        <td className="px-4 py-4">{vehicle.year ?? "-"}</td>
                        <td className="px-4 py-4">
                          <span className={`rounded-full px-3 py-1 text-xs font-medium ${stkStatus.className}`}>
                            {stkStatus.label}
                          </span>
                        </td>
                        <td className="px-4 py-4">
                          {vehicle.repairs_count > 0 ? (
                            <Link
                              href={`/dashboard/zakazky?spz=${encodeURIComponent(vehicle.license_plate)}`}
                              onClick={(event) => event.stopPropagation()}
                              className="font-medium text-brand-600 hover:underline"
                            >
                              {vehicle.repairs_count}
                            </Link>
                          ) : (
                            vehicle.repairs_count
                          )}
                        </td>
                        <td className="relative px-4 py-4 text-right">
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              setOpenMenuVehicleId((prev) => (prev === vehicle.id ? null : vehicle.id));
                            }}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50"
                            aria-label="Akce vozidla"
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </button>
                          {openMenuVehicleId === vehicle.id ? (
                            <div
                              className="absolute right-4 top-12 z-20 min-w-[180px] rounded-lg border border-slate-200 bg-white p-1 shadow-lg"
                              onClick={(event) => event.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  setEditingVehicle({
                                    id: vehicle.id,
                                    customer_id: vehicle.customer_id,
                                    license_plate: vehicle.license_plate,
                                    make: vehicle.make,
                                    model: vehicle.model,
                                    year: vehicle.year != null ? String(vehicle.year) : "",
                                    vin: vehicle.vin ?? "",
                                    mileage: vehicle.mileage != null ? String(vehicle.mileage) : "",
                                    stk_due_date: vehicle.stk_due_date ?? "",
                                    oil_change_km: vehicle.oil_change_km != null ? String(vehicle.oil_change_km) : "",
                                    oil_change_date: vehicle.oil_change_date ?? "",
                                    tyre_change_month: vehicle.tyre_change_month != null ? String(vehicle.tyre_change_month) : "",
                                    current_tyre_type: vehicle.current_tyre_type ?? "",
                                    fuel_type: vehicle.fuel_type ?? "",
                                    engine_volume: vehicle.engine_volume != null ? String(vehicle.engine_volume) : "",
                                    engine_power_kw: vehicle.engine_power_kw != null ? String(vehicle.engine_power_kw) : "",
                                    color: vehicle.color ?? "",
                                    orv_number: vehicle.orv_number ?? "",
                                    notes: vehicle.notes ?? "",
                                  });
                                  setOpenMenuVehicleId(null);
                                  setCreateOpen(true);
                                }}
                                className="block w-full rounded-md px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
                              >
                                Upravit
                              </button>
                              <Link
                                href={`/dashboard/vozidla/${vehicle.id}`}
                                onClick={() => setOpenMenuVehicleId(null)}
                                className="block rounded-md px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
                              >
                                Otevřít detail
                              </Link>
                              <button
                                type="button"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  setOpenMenuVehicleId(null);
                                  setDeleteTargetVehicle(vehicle);
                                }}
                                className="block w-full rounded-md px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50"
                              >
                                Smazat
                              </button>
                            </div>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <p className="text-sm text-slate-700">{`Zobrazeno ${firstVisible}–${lastVisible} z celkem ${totalVehicles} vozidel`}</p>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                disabled={currentPage === 1}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Předchozí
              </button>
              {pages.map((page) => (
                <button
                  key={page}
                  type="button"
                  onClick={() => setCurrentPage(page)}
                  className={`rounded-lg border px-3 py-1.5 text-sm ${
                    page === currentPage
                      ? "border-brand-600 bg-brand-600 text-white"
                      : "border-slate-200 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {page}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
                disabled={currentPage === totalPages}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Další
              </button>
            </div>
          </div>
        </>
      )}

      <VehicleForm
        isOpen={isCreateOpen || !!editingVehicle}
        onClose={() => {
          setCreateOpen(false);
          setEditingVehicle(null);
        }}
        customers={customers}
        vehicle={editingVehicle}
        initialCustomerId={initialCustomerId}
      />
      <AlertDialog open={!!deleteTargetVehicle} onOpenChange={(open) => !open && setDeleteTargetVehicle(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Smazat vozidlo?</AlertDialogTitle>
            <AlertDialogDescription>
              Tato akce je nevratná. Vozidlo bude trvale odstraněno.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Zrušit</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteVehicle}
              disabled={isPending}
              className="bg-red-600 text-white hover:bg-red-700"
            >
              Smazat vozidlo
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
