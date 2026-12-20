import { PageLoadingFallback } from "@/components/ui/page-loading-fallback";

export default function ZakazkyLoading() {
  return <PageLoadingFallback title="Načítám zakázky..." cards={4} />;
}
