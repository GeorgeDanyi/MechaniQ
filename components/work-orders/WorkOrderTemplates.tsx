"use client";

import { useEffect, useMemo, useState } from "react";
import { BookOpen, BookmarkPlus, Trash2, X } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase";
import { toastError, toastSuccess } from "@/lib/toast";

type TemplateItem = {
  name: string;
  quantity: number;
  unit_price: number;
  item_type: string;
};

type TemplatePayload = {
  description: string;
  items: TemplateItem[];
};

type WorkOrderTemplate = {
  id: string;
  name: string;
  description: string;
  items: TemplateItem[];
};

type WorkOrderTemplatesProps = {
  onApply: (template: TemplatePayload) => void;
  currentDescription: string;
  currentItems: unknown[];
  showSaveButton?: boolean;
};

function normalizeTemplateItems(items: unknown): TemplateItem[] {
  if (!Array.isArray(items)) return [];
  return items
    .map((item) => {
      const row = item as Record<string, unknown>;
      return {
        name: String(row.name ?? "").trim(),
        quantity: Number(row.quantity ?? 0),
        unit_price: Number(row.unit_price ?? 0),
        item_type: String(row.item_type ?? "labor"),
      };
    })
    .filter((item) => item.name.length > 0 && Number.isFinite(item.quantity) && item.quantity > 0);
}

export function WorkOrderTemplates({
  onApply,
  currentDescription,
  currentItems,
  showSaveButton = true,
}: WorkOrderTemplatesProps) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [templates, setTemplates] = useState<WorkOrderTemplate[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [newTemplateName, setNewTemplateName] = useState("");

  const loadTemplates = async () => {
    const { data, error } = await supabase
      .from("work_order_templates")
      .select("id, name, description, items")
      .order("name", { ascending: true });

    if (error) {
      toastError("Šablony se nepodařilo načíst.");
      return;
    }

    const mapped = ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
      id: String(row.id ?? ""),
      name: String(row.name ?? ""),
      description: String(row.description ?? ""),
      items: normalizeTemplateItems(row.items),
    }));
    setTemplates(mapped);
  };

  useEffect(() => {
    loadTemplates();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSave = async () => {
    const name = newTemplateName.trim();
    if (!name) {
      toastError("Vyplňte název šablony.");
      return;
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      toastError("Pro uložení šablony musíte být přihlášen.");
      return;
    }

    const { error } = await supabase.from("work_order_templates").insert({
      user_id: user.id,
      name,
      description: currentDescription || "",
      items: currentItems,
    } as never);

    if (error) {
      toastError("Šablonu se nepodařilo uložit.");
      return;
    }

    await loadTemplates();
    setShowSaveModal(false);
    setNewTemplateName("");
    toastSuccess("Šablona byla uložena.");
  };

  const handleApply = (template: WorkOrderTemplate) => {
    onApply({
      description: template.description ?? "",
      items: template.items ?? [],
    });
    setShowModal(false);
  };

  const handleDelete = async (templateId: string) => {
    const { error } = await supabase.from("work_order_templates").delete().eq("id", templateId);
    if (error) {
      toastError("Šablonu se nepodařilo smazat.");
      return;
    }
    setTemplates((prev) => prev.filter((template) => template.id !== templateId));
    toastSuccess("Šablona byla smazána.");
  };

  return (
    <>
      <div className="mb-3 flex flex-wrap gap-2">
        <button
          type="button"
          className="btn-secondary inline-flex items-center gap-2"
          onClick={() => setShowModal(true)}
        >
          <BookOpen className="h-4 w-4" />
          Načíst šablonu
        </button>

        {showSaveButton ? (
          <button
            type="button"
            className="btn-secondary inline-flex items-center gap-2"
            onClick={() => setShowSaveModal(true)}
          >
            <BookmarkPlus className="h-4 w-4" />
            Uložit jako šablonu
          </button>
        ) : null}
      </div>

      {showModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-gray-900">Vybrat šablonu</h3>
              <button type="button" className="text-ink-secondary hover:text-gray-700" onClick={() => setShowModal(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex max-h-80 flex-col gap-2 overflow-y-auto">
              {templates.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-gray-200 py-8">
                  <BookOpen className="h-5 w-5 text-ink-tertiary" />
                  <p className="mt-2 text-sm text-ink-tertiary">Zatím žádné šablony</p>
                </div>
              ) : (
                templates.map((template) => (
                  <button
                    key={template.id}
                    type="button"
                    className="card-clickable flex items-center justify-between p-4 text-left"
                    onClick={() => handleApply(template)}
                  >
                    <div>
                      <p className="font-semibold text-gray-900">{template.name}</p>
                      <p className="text-sm text-ink-tertiary">
                        {template.items.length} {template.items.length === 1 ? "položka" : "položky"}
                      </p>
                    </div>
                    <span
                      role="button"
                      tabIndex={0}
                      className="text-red-400"
                      onClick={(event) => {
                        event.stopPropagation();
                        handleDelete(template.id);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          event.stopPropagation();
                          handleDelete(template.id);
                        }
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}

      {showSaveModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-gray-900">Uložit jako šablonu</h3>
            <input
              value={newTemplateName}
              onChange={(event) => setNewTemplateName(event.target.value)}
              placeholder="Např. Výměna oleje Škoda TDI"
              className="mt-2 w-full rounded-lg border border-gray-200 px-4 py-3 text-sm"
            />
            <p className="mt-2 text-sm text-ink-secondary">
              Popis: {(currentDescription || "Bez popisu").slice(0, 60)}
              {(currentDescription || "").length > 60 ? "..." : ""}
            </p>
            <p className="text-sm text-ink-secondary">Položky: {currentItems.length}</p>

            <button type="button" className="btn-primary mt-4 w-full" onClick={handleSave}>
              Uložit
            </button>
            <button type="button" className="btn-secondary mt-2 w-full" onClick={() => setShowSaveModal(false)}>
              Zrušit
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
