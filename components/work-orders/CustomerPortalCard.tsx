"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  Mail,
  MessageCircle,
  Send,
} from "lucide-react";
import {
  ensurePublicPortalToken,
  requestCustomerApproval,
  sendPortalLinkByEmail,
} from "@/app/actions/dvi";
import { Button } from "@/components/ui/button";
import type { ApprovalStatus } from "@/lib/database.types";
import { getApprovalStatusMeta } from "@/lib/dvi-types";
import { toastError, toastSuccess } from "@/lib/toast";
import { cn } from "@/lib/utils";

type CustomerPortalCardProps = {
  workOrderId: string;
  orderNumber: string | null;
  vehiclePlate: string;
  customerName: string;
  customerPhone: string | null;
  customerEmail: string | null;
  initialToken: string | null;
  initialApprovalStatus: ApprovalStatus;
  approvalRequestedAt: string | null;
  approvalRespondedAt: string | null;
  approvalCustomerNote: string | null;
};

const dateTimeFormatter = new Intl.DateTimeFormat("cs-CZ", {
  dateStyle: "medium",
  timeStyle: "short",
});

function formatWhatsAppPhone(phone: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/[^\d+]/g, "");
  if (!digits) return null;
  if (digits.startsWith("+")) return digits.slice(1);
  if (digits.startsWith("00")) return digits.slice(2);
  if (digits.length === 9) return `420${digits}`;
  return digits;
}

export function CustomerPortalCard({
  workOrderId,
  orderNumber,
  vehiclePlate,
  customerName,
  customerPhone,
  customerEmail,
  initialToken,
  initialApprovalStatus,
  approvalRequestedAt,
  approvalRespondedAt,
  approvalCustomerNote,
}: CustomerPortalCardProps) {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(initialToken);
  const [approvalStatus, setApprovalStatus] = useState<ApprovalStatus>(initialApprovalStatus);
  const [copied, setCopied] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [sendingEmail, setSendingEmail] = useState(false);

  const approvalMeta = getApprovalStatusMeta(approvalStatus);

  const buildPortalUrl = (tok: string) => {
    if (typeof window === "undefined") return `/stav/${tok}`;
    return `${window.location.origin}/stav/${tok}`;
  };

  const handleEnablePortal = () => {
    startTransition(async () => {
      const result = await ensurePublicPortalToken(workOrderId);
      if (!result.success || !result.data) {
        toastError(result.error ?? "Odkaz na klientský portál se nepodařilo vytvořit.");
        return;
      }
      setToken(result.data.token);
      toastSuccess("Odkaz klientského portálu byl vytvořen.");
      router.refresh();
    });
  };

  const handleRequestApproval = () => {
    startTransition(async () => {
      const result = await requestCustomerApproval(workOrderId, true);
      if (!result.success || !result.data) {
        toastError(result.error ?? "Žádost o schválení se nepodařilo připravit.");
        return;
      }
      setToken(result.data.token);
      setApprovalStatus("pending_approval");
      toastSuccess("Klientský portál je připraven ke schválení. Pošlete odkaz zákazníkovi.");
      router.refresh();
    });
  };

  const handleCopyLink = async () => {
    if (!token) return;
    const url = buildPortalUrl(token);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toastSuccess("Odkaz zkopírován do schránky.");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toastError("Kopírování selhalo.");
    }
  };

  const handleOpenWhatsApp = () => {
    if (!token) return;
    const url = buildPortalUrl(token);
    const waPhone = formatWhatsAppPhone(customerPhone);
    const text = `Dobrý den ${customerName}, posíláme přehled a kontrolu k zakázce ${orderNumber ?? ""} (${vehiclePlate}). Zde můžete sledovat stav a schválit opravu: ${url}`;
    const waUrl = waPhone
      ? `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(waUrl, "_blank", "noopener,noreferrer");
  };

  const handleSendEmail = async () => {
    if (!token) return;
    setSendingEmail(true);
    try {
      const url = buildPortalUrl(token);
      const result = await sendPortalLinkByEmail(workOrderId, url);
      if (!result.success) {
        toastError(result.error ?? "E-mail se nepodařilo odeslat.");
        return;
      }
      toastSuccess(`Odkaz na portál byl odeslán na ${customerEmail}.`);
    } finally {
      setSendingEmail(false);
    }
  };

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <Globe className="h-4 w-4 text-brand-600" />
          <h3 className="text-sm font-semibold text-slate-900">Klientský portál</h3>
        </div>
        <span className={cn("inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-medium", approvalMeta.badgeClass)}>
          {approvalMeta.label}
        </span>
      </div>

      <p className="mt-2 text-xs text-ink-secondary">
        Sdílejte se zákazníkem živý stav opravy, digitální prohlídku (DVI) s fotkami a 1-click schválení rozpočtu.
      </p>

      {approvalRespondedAt ? (
        <div
          className={cn(
            "mt-3 rounded-lg border p-3 text-xs",
            approvalStatus === "approved"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          )}
        >
          <p className="font-semibold">
            {approvalStatus === "approved" ? "Zákazník schválil opravu" : "Zákazník zamítl / žádá kontakt"}
          </p>
          <p className="mt-0.5 text-[11px] opacity-80">
            {dateTimeFormatter.format(new Date(approvalRespondedAt))}
          </p>
          {approvalCustomerNote ? (
            <p className="mt-1.5 border-t border-current/15 pt-1.5 italic">
              &ldquo;{approvalCustomerNote}&rdquo;
            </p>
          ) : null}
        </div>
      ) : approvalRequestedAt && approvalStatus === "pending_approval" ? (
        <p className="mt-2 text-[11px] text-amber-700">
          Schválení vyžádáno: {dateTimeFormatter.format(new Date(approvalRequestedAt))}
        </p>
      ) : null}

      <div className="mt-3 space-y-2">
        <Button
          type="button"
          onClick={handleRequestApproval}
          disabled={isPending}
          className="h-9 w-full gap-1.5 bg-brand-600 text-xs font-medium text-white hover:bg-brand-700"
        >
          {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
          {approvalStatus === "pending_approval"
            ? "Znovu vyžádat schválení"
            : "Vyžádat schválení rozpočtu"}
        </Button>

        {!token ? (
          <Button
            type="button"
            variant="outline"
            onClick={handleEnablePortal}
            disabled={isPending}
            className="h-9 w-full text-xs"
          >
            Vytvořit odkaz pro sledování stavu
          </Button>
        ) : (
          <div className="space-y-2 pt-1">
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCopyLink}
                className="h-8 gap-1.5 text-xs"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Zkopírováno" : "Kopírovat"}
              </Button>
              <a
                href={`/stav/${token}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Náhled
              </a>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleOpenWhatsApp}
                className="h-8 gap-1.5 border-emerald-200 bg-emerald-50/70 text-xs text-emerald-800 hover:bg-emerald-100/70"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                WhatsApp
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleSendEmail}
                disabled={sendingEmail || !customerEmail}
                title={customerEmail ? `Odeslat na ${customerEmail}` : "Zákazník nemá e-mail"}
                className="h-8 gap-1.5 text-xs"
              >
                {sendingEmail ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mail className="h-3.5 w-3.5" />}
                E-mail
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
