"use client";

import { useMemo, useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { updateSmsTemplate } from "@/app/actions/sms-templates";
import { Button } from "@/components/ui/button";
import { toastError, toastSuccess } from "@/lib/toast";
import {
  SMS_TEMPLATE_PREVIEW_VALUES,
  SMS_TEMPLATE_TRIGGER_LABEL,
  SMS_TEMPLATE_VARIABLE_HINT,
  renderSmsTemplatePreview,
} from "@/lib/sms-templates";
import type { SmsTemplateTrigger } from "@/lib/database.types";

type SmsTemplateRow = {
  id: string;
  name: string;
  trigger: SmsTemplateTrigger;
  message: string;
  is_active: boolean;
};

type SmsTemplateDraft = SmsTemplateRow & { isDirty: boolean };

const triggerOrder: SmsTemplateTrigger[] = [
  "order_received",
  "order_diagnosis",
  "order_waiting_parts",
  "order_in_progress",
  "order_done",
  "order_delivered",
  "appointment_reminder",
  "feedback_request",
  "custom",
];

function countSmsSegments(length: number) {
  if (length <= 0) return 0;
  return Math.ceil(length / 160);
}

export function SmsTemplatesSettings({ initialTemplates }: { initialTemplates: SmsTemplateRow[] }) {
  const [isPending, startTransition] = useTransition();
  const [templates, setTemplates] = useState<SmsTemplateDraft[]>(
    initialTemplates.map((item) => ({ ...item, isDirty: false }))
  );

  const orderedTemplates = useMemo(
    () =>
      [...templates].sort((a, b) => {
        const leftIndex = triggerOrder.indexOf(a.trigger);
        const rightIndex = triggerOrder.indexOf(b.trigger);
        if (leftIndex === -1 || rightIndex === -1) {
          return a.name.localeCompare(b.name, "cs");
        }
        return leftIndex - rightIndex;
      }),
    [templates]
  );

  const updateDraft = (id: string, patch: Partial<SmsTemplateDraft>) => {
    setTemplates((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch, isDirty: true } : item))
    );
  };

  const saveTemplate = (item: SmsTemplateDraft) => {
    startTransition(async () => {
      const result = await updateSmsTemplate({
        id: item.id,
        name: item.name,
        message: item.message,
        is_active: item.is_active,
      });

      if (!result.success || !result.data) {
        toastError(result.error ?? "Šablonu se nepodařilo uložit.");
        return;
      }

      setTemplates((prev) =>
        prev.map((row) =>
          row.id === item.id
            ? { ...row, ...result.data!, isDirty: false }
            : row
        )
      );
      toastSuccess("Šablona SMS byla uložena.");
    });
  };

  return (
    <section className="space-y-4">
      {orderedTemplates.map((template) => {
        const length = template.message.length;
        const segments = countSmsSegments(length);
        const preview = renderSmsTemplatePreview(template.message, SMS_TEMPLATE_PREVIEW_VALUES);

        return (
          <article key={template.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-wide text-ink-secondary">
                  Trigger: {SMS_TEMPLATE_TRIGGER_LABEL[template.trigger]}
                </p>
                <input
                  value={template.name}
                  onChange={(event) => updateDraft(template.id, { name: event.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-base font-semibold text-slate-900"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={template.is_active}
                  onChange={(event) => updateDraft(template.id, { is_active: event.target.checked })}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Automatické odesílání zapnuto
              </label>
            </div>

            <div className="mt-4">
              <label className="mb-1 block text-sm font-medium text-slate-700">Text šablony</label>
              <textarea
                value={template.message}
                onChange={(event) => updateDraft(template.id, { message: event.target.value })}
                rows={4}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <p className="mt-1 text-xs text-ink-secondary">Proměnné: {SMS_TEMPLATE_VARIABLE_HINT}</p>
            </div>

            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs uppercase tracking-wide text-ink-secondary">Preview</p>
                <p className="mt-1 text-sm text-slate-800">{preview}</p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs uppercase tracking-wide text-ink-secondary">Délka zprávy</p>
                <p className="mt-1 text-sm text-slate-800">
                  {length} znaků · {segments <= 1 ? "1 SMS" : `${segments} SMS`}
                </p>
                <p className="mt-1 text-xs text-ink-secondary">1 SMS = 160 znaků</p>
              </div>
            </div>

            <div className="mt-4 flex justify-end">
              <Button
                onClick={() => saveTemplate(template)}
                disabled={isPending || !template.isDirty}
                className="bg-brand-600 text-white hover:bg-brand-700"
              >
                {isPending ? (
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Ukládám...
                  </span>
                ) : (
                  "Uložit šablonu"
                )}
              </Button>
            </div>
          </article>
        );
      })}
    </section>
  );
}
