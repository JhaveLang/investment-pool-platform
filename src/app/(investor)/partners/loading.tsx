import { SkeletonHeader, SkeletonList, SkeletonPage, SkeletonStats } from "@/components/ui/skeleton";

/** While the partner list loads: title, the two figures and the list. */
export default function PartnersLoading() {
  return (
    <SkeletonPage>
      <SkeletonHeader />
      <SkeletonStats count={2} />
      <SkeletonList rows={6} />
    </SkeletonPage>
  );
}
