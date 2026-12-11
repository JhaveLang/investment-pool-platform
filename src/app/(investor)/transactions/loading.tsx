import { SkeletonHeader, SkeletonPage, SkeletonTable } from "@/components/ui/skeleton";

/** While the bookings load: title, filters and the list of bookings. */
export default function TransactionsLoading() {
  return (
    <SkeletonPage>
      <SkeletonHeader actions={1} />
      <SkeletonTable rows={10} columns={4} />
    </SkeletonPage>
  );
}
