/**
 * Who sends a deposit or receives a payout, in full: the holder of the investor's bank account or wallet. Shown to the
 * admin next to the destination so the money can be matched to a person (owner's rule, 18.12.2026). A record without
 * one is flagged, except a payout booked after it was paid outside the system, which stores no destination.
 */
export function HolderName({ label, name, missing, hasDestination = true }: {
  label: string;
  name: string | null;
  missing: string;
  hasDestination?: boolean;
}) {
  if (name) {
    return <p className="text-xs"><span className="text-subtle">{label}: </span><span className="font-medium text-fg">{name}</span></p>;
  }
  return hasDestination ? <p className="text-xs font-medium text-loss">{missing}</p> : null;
}
