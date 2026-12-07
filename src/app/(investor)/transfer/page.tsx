import { MoveMoneyHeader } from "@/components/transactions/move-money-header";
import { TransferForm } from "@/components/transactions/transfer-form";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { getI18n, pageMetadata } from "@/i18n/server";
import { requireInvestor } from "@/server/auth/guards";
import { getAvailableBalance } from "@/server/queries/investor";

export const generateMetadata = pageMetadata(messages => messages.transfers.title);

export default async function TransferPage() {
  const user = await requireInvestor();
  const { messages } = await getI18n();
  const overview = await getAvailableBalance(user.id);
  return (
    <div className="flex flex-col gap-4 lg:gap-6">
      <MoveMoneyHeader active="transfer" overview={overview} />
      <Card className="lg:max-w-xl">
        <CardHeader title={messages.transfers.title} icon="swap" />
        <CardContent><TransferForm /></CardContent>
      </Card>
    </div>
  );
}
