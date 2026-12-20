import { PageLoadingFallback } from "@/components/ui/page-loading-fallback";

export default function FakturyLoading() {
  return <PageLoadingFallback title="Načítám faktury..." cards={3} />;
}
