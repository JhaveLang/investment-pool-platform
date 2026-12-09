import { SavingsPlanPanel } from "@/components/savings/savings-plan-panel";
import { MoveMoneyHeader } from "@/components/transactions/move-money-header";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { getI18n, pageMetadata } from "@/i18n/server";
import { requireInvestor } from "@/server/auth/guards";
import { getAvailableBalance } from "@/server/queries/investor";
import { getSavingsPlanForUser } from "@/server/queries/savings-plans";

export const generateMetadata = pageMetadata((messages) => messages.savings.title);

/** "Sparplan": a standing order at the investor's own bank that pays in the same amount every month. */
export default async function SavingsPlanPage() {
  const user = await requireInvestor();
  const { messages } = await getI18n();
  const [overview, saved] = await Promise.all([getAvailableBalance(user.id), getSavingsPlanForUser(user.id)]);
  return (
    <div className="flex flex-col gap-4 lg:gap-6">
      <MoveMoneyHeader active="savings" overview={overview} />
      <Card className="lg:max-w-2xl">
        <CardHeader title={messages.savings.title} description={messages.savings.description} icon="clock" />
        <CardContent>
          <SavingsPlanPanel
            plan={saved ? { id: saved.plan.id, amountCents: saved.plan.amountCents, dayOfMonth: saved.plan.dayOfMonth, reference: saved.plan.reference, startsOn: saved.plan.startsOn, orderConfirmedAt: saved.plan.orderConfirmedAt?.toISOString() ?? null } : null}
            account={saved?.account ?? null} payments={saved?.payments ?? 0} lastReceivedOn={saved?.lastReceivedOn ?? null} />
        </CardContent>
      </Card>
    </div>
  );
}
