import type { ActionState } from "./action-state";

export type TransferReview = {
  reviewId: string;
  recipientCode: string;
  maskedName: string;
  amountCents: number;
  remainingCents: number;
  canEmailBoth: boolean;
};

export type TransferState = ActionState | { status: "review"; review: TransferReview };

export function maskRecipientName(name: string) {
  const parts = name.trim().split(/\s+/u);
  const visibleParts = parts.length > 1 ? [parts[0], parts[parts.length - 1]] : parts;
  return visibleParts.map(part => (Array.from(part)[0] ?? "") + "•••").join(" ");
}
