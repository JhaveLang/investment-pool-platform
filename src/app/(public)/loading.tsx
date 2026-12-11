import { Skeleton, SkeletonPage } from "@/components/ui/skeleton";

/** While a public page loads: a heading and paragraphs of text. */
export default function PublicLoading() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-12 sm:px-6">
      <SkeletonPage>
        <Skeleton className="h-10 w-72 sm:h-12 sm:w-96" />
        <div className="flex flex-col gap-3">
          {["w-full", "w-11/12", "w-10/12", "w-9/12"].map((lineWidth) => <Skeleton key={lineWidth} className={`h-4 ${lineWidth}`} />)}
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((index) => (
            <div key={index} className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-5">
              <Skeleton className="h-5 w-32" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-4/5" />
            </div>
          ))}
        </div>
      </SkeletonPage>
    </div>
  );
}
