import { PageLoadingFallback } from "@/components/ui/page-loading-fallback";

export default function NastaveniLoading() {
  return <PageLoadingFallback title="Načítám nastavení..." cards={3} />;
}
