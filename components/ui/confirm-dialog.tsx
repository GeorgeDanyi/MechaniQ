"use client";

import { FormEvent, ReactNode, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormModal } from "@/components/ui/form-modal";

type ConfirmDialogProps = {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  description: ReactNode;
  cancelLabel?: string;
  confirmLabel?: string;
  confirmClassName?: string;
};

export function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  cancelLabel = "Zrušit",
  confirmLabel = "Potvrdit",
  confirmClassName = "bg-red-600 text-white hover:bg-red-700",
}: ConfirmDialogProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleConfirm = async (event: FormEvent) => {
    event.preventDefault();
    setIsSubmitting(true);

    try {
      await onConfirm();
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <FormModal title={title} isOpen={isOpen} onClose={onClose}>
      <form onSubmit={handleConfirm} className="space-y-5">
        <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 text-red-600" />
          <p className="text-sm text-red-800">{description}</p>
        </div>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
            {cancelLabel}
          </Button>
          <Button
            type="submit"
            className={confirmClassName}
            disabled={isSubmitting}
          >
            {isSubmitting ? "Probíhá..." : confirmLabel}
          </Button>
        </div>
      </form>
    </FormModal>
  );
}
