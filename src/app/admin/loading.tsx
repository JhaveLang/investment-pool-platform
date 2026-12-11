import { SkeletonHeader, SkeletonPage, SkeletonStats, SkeletonTable } from "@/components/ui/skeleton";

/** While an admin page loads: its title, the figure cards and a table, in the page's own shapes. */
export default function AdminLoading() {
  return (
    <SkeletonPage>
      <SkeletonHeader actions={1} />
      <SkeletonStats count={4} />
      <SkeletonTable rows={8} columns={5} />
    </SkeletonPage>
  );
}
