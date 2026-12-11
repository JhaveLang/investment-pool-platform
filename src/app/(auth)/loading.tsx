import { Skeleton, SkeletonPage } from "@/components/ui/skeleton";

/** While the sign-in or registration page loads: the form card. */
export default function AuthLoading() {
  return (
    <div className="mx-auto w-full max-w-md px-4 py-16">
      <SkeletonPage>
        <div className="flex flex-col gap-5 rounded-xl border border-line bg-surface p-6">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-4 w-56" />
          {[0, 1].map((index) => (
            <div key={index} className="flex flex-col gap-2"><Skeleton className="h-3 w-24" /><Skeleton className="h-11 w-full rounded-lg" /></div>
          ))}
          <Skeleton className="h-11 w-full rounded-lg" />
        </div>
      </SkeletonPage>
    </div>
  );
}
