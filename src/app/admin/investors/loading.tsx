import { SkeletonHeader, SkeletonPage, SkeletonTable } from "@/components/ui/skeleton";

/** While the investor list loads (e.g. after choosing a month): title, filters and the table's rows. */
export default function InvestorsLoading() {
  return (
    <SkeletonPage>
      <SkeletonHeader actions={3} />
      <SkeletonTable rows={10} columns={7} />
    </SkeletonPage>
  );
}
