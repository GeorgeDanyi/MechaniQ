"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { deleteVehicle } from "@/app/actions/vehicles";
import { VehicleForm, type VehicleCustomerOption, type VehicleFormValues } from "@/components/vehicles/vehicle-form";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button } from "@/components/ui/button";
import { toastError, toastSuccess } from "@/lib/toast";

type VehicleDetailActionsProps = {
  vehicle: {
    id: string;
    customer_id: string;
    license_plate: string;
    make: string | null;
    model: string | null;
    year: number | null;
    vin: string | null;
    mileage: number | null;
    stk_due_date: string | null;
    oil_change_km: number | null;
    oil_change_date: string | null;
    tyre_change_month: number | null;
    current_tyre_type: string | null;
    fuel_type?: string | null;
    engine_volume?: number | null;
    engine_power_kw?: number | null;
    color?: string | null;
    orv_number?: string | null;
    notes: string | null;
  };
  customers: VehicleCustomerOption[];
};

export function VehicleDetailActions({ vehicle, customers }: VehicleDetailActionsProps) {
  const router = useRouter();
  const [isEditOpen, setEditOpen] = useState(false);
  const [isDeleteOpen, setDeleteOpen] = useState(false);
  const [, startTransition] = useTransition();

  const formValues = useMemo<VehicleFormValues>(
    () => ({
      id: vehicle.id,
      customer_id: vehicle.customer_id,
      license_plate: vehicle.license_plate,
      make: vehicle.make ?? "",
      model: vehicle.model ?? "",
      year: vehicle.year ? String(vehicle.year) : "",
      vin: vehicle.vin ?? "",
      mileage: vehicle.mileage ? String(vehicle.mileage) : "",
      stk_due_date: vehicle.stk_due_date ?? "",
      oil_change_km: vehicle.oil_change_km ? String(vehicle.oil_change_km) : "",
      oil_change_date: vehicle.oil_change_date ?? "",
      tyre_change_month: vehicle.tyre_change_month ? String(vehicle.tyre_change_month) : "",
      current_tyre_type: vehicle.current_tyre_type ?? "",
      fuel_type: vehicle.fuel_type ?? "",
      engine_volume: vehicle.engine_volume ? String(vehicle.engine_volume) : "",
      engine_power_kw: vehicle.engine_power_kw ? String(vehicle.engine_power_kw) : "",
      color: vehicle.color ?? "",
      orv_number: vehicle.orv_number ?? "",
      notes: vehicle.notes ?? "",
    }),
    [vehicle]
  );

  const handleDelete = async () => {
    startTransition(async () => {
      const result = await deleteVehicle(vehicle.id);
      if (!result.success) {
        toastError(result.error ?? "Vozidlo se nepodařilo smazat.");
        return;
      }
      toastSuccess("Vozidlo bylo smazáno.");
      router.push("/dashboard/vozidla");
      router.refresh();
    });
  };

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => setEditOpen(true)} className="gap-2">
          <Pencil className="h-4 w-4" />
          Upravit
        </Button>
        <Button variant="destructive" onClick={() => setDeleteOpen(true)} className="gap-2">
          <Trash2 className="h-4 w-4" />
          Smazat
        </Button>
        <Button asChild className="gap-2 bg-brand-600 text-white hover:bg-brand-700">
          <Link href={`/dashboard/zakazky?customer_id=${vehicle.customer_id}&vehicle_id=${vehicle.id}`}>
            <Plus className="h-4 w-4" />
            Nová zakázka pro toto auto
          </Link>
        </Button>
      </div>

      <VehicleForm isOpen={isEditOpen} onClose={() => setEditOpen(false)} customers={customers} vehicle={formValues} />

      <ConfirmDialog
        isOpen={isDeleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={handleDelete}
        title="Smazat vozidlo?"
        description="Tato akce je nevratná. Pokud má vozidlo servisní zakázky, smazání nebude povoleno."
      />
    </>
  );
}
