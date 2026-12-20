import { PageLoadingFallback } from "@/components/ui/page-loading-fallback";

export default function VozidlaLoading() {
  return <PageLoadingFallback title="Načítám vozidla..." cards={3} />;
}
