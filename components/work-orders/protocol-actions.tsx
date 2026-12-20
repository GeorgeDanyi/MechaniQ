"use client";

import { Download, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toastError, toastSuccess } from "@/lib/toast";

type ProtocolActionsProps = {
  filename: string;
  targetId?: string;
};

type Html2PdfFn = (element: HTMLElement, options: unknown) => Promise<void>;

export function ProtocolActions({ filename, targetId = "protocol-print-content" }: ProtocolActionsProps) {
  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPdf = async () => {
    const target = document.getElementById(targetId);
    if (!target) {
      toastError("Obsah protokolu se nepodařilo najít.");
      return;
    }

    try {
      const html2pdfLib = await import("html2pdf.js");
      const html2pdf = (html2pdfLib.default ?? html2pdfLib) as unknown as Html2PdfFn;
      await html2pdf(target, {
        margin: 8,
        filename,
        image: { type: "jpeg", quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true },
        jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
      });
      toastSuccess("PDF bylo staženo.");
    } catch {
      toastError("Generování PDF selhalo.");
    }
  };

  return (
    <div className="flex flex-wrap gap-2 print:hidden">
      <Button type="button" variant="outline" className="gap-2" onClick={handlePrint}>
        <Printer className="h-4 w-4" />
        Vytisknout protokol
      </Button>
      <Button type="button" className="gap-2 bg-brand-600 text-white hover:bg-brand-700" onClick={handleDownloadPdf}>
        <Download className="h-4 w-4" />
        Stáhnout PDF
      </Button>
    </div>
  );
}
