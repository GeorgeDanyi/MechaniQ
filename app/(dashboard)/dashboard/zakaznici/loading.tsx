import { PageLoadingFallback } from "@/components/ui/page-loading-fallback";

export default function ZakazniciLoading() {
  return <PageLoadingFallback title="Načítám zákazníky..." cards={3} />;
}
