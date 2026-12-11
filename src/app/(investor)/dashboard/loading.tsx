import { SkeletonChart, SkeletonHeader, SkeletonList, SkeletonPage, SkeletonStats } from "@/components/ui/skeleton";

/** While the dashboard loads: greeting, the balance figures, the chart and the latest bookings. */
export default function DashboardLoading() {
  return (
    <SkeletonPage>
      <SkeletonHeader />
      <SkeletonStats count={3} />
      <SkeletonChart />
      <SkeletonList rows={5} />
    </SkeletonPage>
  );
}
