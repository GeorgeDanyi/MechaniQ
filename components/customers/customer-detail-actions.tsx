"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download, Pencil, Plus, ShieldAlert, Trash2 } from "lucide-react";
import { anonymizeCustomer, deleteCustomer } from "@/app/actions/customers";
import { CustomerForm, type CustomerFormValues } from "@/components/customers/customer-form";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button } from "@/components/ui/button";
import { toastError, toastSuccess } from "@/lib/toast";

type CustomerDetailActionsProps = {
  customer: {
    id: string;
    customer_type: string;
    ico: string | null;
    dic?: string | null;
    first_name: string;
    last_name: string;
    phone: string | null;
    email: string | null;
    address: string | null;
    notes: string | null;
    marketing_opt_out?: boolean | null;
    anonymized_at?: string | null;
  };
};

function parseAddress(address: string | null) {
  const [street = "", city = "", zip = ""] = (address ?? "").split(",").map((value) => value.trim());
  return { street, city, zip };
}

export function CustomerDetailActions({ customer }: CustomerDetailActionsProps) {
  const router = useRouter();
  const [isEditOpen, setEditOpen] = useState(false);
  const [isDeleteOpen, setDeleteOpen] = useState(false);
  const [isAnonymizeOpen, setAnonymizeOpen] = useState(false);
  const [, startTransition] = useTransition();

  const formValues = useMemo<CustomerFormValues & { phone: string | null }>(() => {
    const { street, city, zip } = parseAddress(customer.address);
    return {
      id: customer.id,
      customer_type: customer.customer_type === "firma" ? "firma" : "fyzicka",
      ico: customer.ico ?? "",
      dic: customer.dic ?? "",
      company_name: customer.customer_type === "firma" ? customer.first_name : "",
      first_name: customer.first_name,
      last_name: customer.last_name,
      phone_prefix: customer.phone?.trim().startsWith("+421") ? "+421" : "+420",
      phone_number: customer.phone ? customer.phone.replace(/^\+\d{3}\s?/, "").trim() : "",
      phone: customer.phone,
      email: customer.email ?? "",
      address: customer.address ?? "",
      street,
      city,
      zip,
      notes: customer.notes ?? "",
      marketing_opt_out: Boolean(customer.marketing_opt_out),
    };
  }, [customer]);

  const handleDelete = async () => {
    startTransition(async () => {
      const result = await deleteCustomer(customer.id);
      if (!result.success) {
        toastError(result.error ?? "Zákazníka se nepodařilo smazat.");
        return;
      }

      toastSuccess("Zákazník byl smazán.");
      router.push("/dashboard/zakaznici");
      router.refresh();
    });
  };

  const handleAnonymize = async () => {
    startTransition(async () => {
      const result = await anonymizeCustomer(customer.id);
      if (!result.success) {
        toastError(result.error ?? "Zákazníka se nepodařilo anonymizovat.");
        return;
      }

      toastSuccess("Osobní údaje zákazníka byly anonymizovány (historie faktur zůstala zachována).");
      setAnonymizeOpen(false);
      router.refresh();
    });
  };

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" className="gap-2">
          <a href={`/api/customers/${customer.id}/export`} download>
            <Download className="h-4 w-4" />
            GDPR Export
          </a>
        </Button>
        {!customer.anonymized_at ? (
          <Button
            variant="outline"
            onClick={() => setAnonymizeOpen(true)}
            className="gap-2 border-amber-200 text-amber-800 hover:bg-amber-50"
          >
            <ShieldAlert className="h-4 w-4" />
            Anonymizovat
          </Button>
        ) : null}
        <Button variant="outline" onClick={() => setEditOpen(true)} className="gap-2">
          <Pencil className="h-4 w-4" />
          Upravit
        </Button>
        <Button variant="destructive" onClick={() => setDeleteOpen(true)} className="gap-2">
          <Trash2 className="h-4 w-4" />
          Smazat
        </Button>
        <Button asChild className="gap-2 bg-brand-600 text-white hover:bg-brand-700">
          <Link href={`/dashboard/zakazky?customer_id=${customer.id}`}>
            <Plus className="h-4 w-4" />
            Nová zakázka
          </Link>
        </Button>
      </div>

      <CustomerForm
        isOpen={isEditOpen}
        onClose={() => setEditOpen(false)}
        customer={formValues}
        onAddVehicle={() => {}}
      />

      <ConfirmDialog
        isOpen={isDeleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={handleDelete}
        title="Smazat zákazníka?"
        description="Tato akce je nevratná. Pokud má zákazník zakázky, systém smazání nepovolí."
      />

      <ConfirmDialog
        isOpen={isAnonymizeOpen}
        onClose={() => setAnonymizeOpen(false)}
        onConfirm={handleAnonymize}
        title="Anonymizovat osobní údaje (GDPR)?"
        description="Jméno, telefon, e-mail, adresa, poznámky a podpis zákazníka budou nevratně nahrazeny anonymními údaji a odhlášeny z připomínek. Vystavené faktury si ponechají svůj zákonný archivní otisk."
      />

    </>
  );
}
