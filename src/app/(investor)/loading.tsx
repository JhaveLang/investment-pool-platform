import { Skeleton, SkeletonForm, SkeletonList, SkeletonPage } from "@/components/ui/skeleton";

/** While an investor page loads: the tabs, the balance strip, a form and a list, in the page's own shapes. */
export default function InvestorLoading() {
  return (
    <SkeletonPage>
      <div className="flex flex-wrap gap-2">
        {[0, 1, 2, 3].map((index) => <Skeleton key={index} className="h-11 w-36 rounded-lg" />)}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-raised p-5">
        <div className="flex flex-col gap-2"><Skeleton className="h-3 w-48" /><Skeleton className="h-8 w-40" /></div>
        <div className="flex flex-col items-end gap-2"><Skeleton className="h-3 w-40" /><Skeleton className="h-6 w-24" /></div>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,36rem)_1fr]">
        <SkeletonForm fields={3} />
      </div>
      <SkeletonList rows={4} />
    </SkeletonPage>
  );
}
