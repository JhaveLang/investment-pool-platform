"use client";

import { useState, useTransition } from "react";
import { replaceHiddenPasswordsAction } from "@/actions/invitations";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { useMessages } from "@/i18n/client";

/**
 * Owner's rule (22 December 2026): every investor's password is visible in admin. Investors whose own password from
 * before the rule isn't stored get a new one in the team's pattern; nothing is emailed.
 */
export function HiddenPasswordsCard({ count, canCreate }: { count: number; canCreate: boolean }) {
  const text = useMessages().invitations.hiddenPasswords;
  const [confirming, setConfirming] = useState(false);
  const [running, startRunning] = useTransition();
  const [done, setDone] = useState(0);
  const [result, setResult] = useState<{ tone: "success" | "error"; message: string } | null>(null);

  const run = () => startRunning(async () => {
    setConfirming(false);
    setResult(null);
    let total = 0;
    // One group at a time until none is left (or a group changes nothing, so it can't loop forever).
    for (;;) {
      const step = await replaceHiddenPasswordsAction();
      if (step.status === "error") { setResult({ tone: "error", message: step.message }); return; }
      total += step.created;
      setDone(total);
      if (step.remaining === 0 || step.created === 0) break;
    }
    setResult({ tone: "success", message: text.done(total) });
  });

  return (
    <Card className="mb-6">
      <CardHeader title={text.title} description={text.description} icon="lock" />
      <CardContent className="space-y-4">
        {result ? <Alert tone={result.tone}>{result.message}</Alert> : null}
        <p className="text-sm font-medium text-fg">{text.count(count)}</p>
        {count > 0 && canCreate ? (confirming ? (
          <div className="rounded-lg border border-warn/30 bg-warn/5 p-3">
            <p className="text-sm text-muted">{text.warning(count)}</p>
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setConfirming(false)}>{text.cancel}</Button>
              <Button type="button" variant="danger" onClick={run}>{text.confirm}</Button>
            </div>
          </div>
        ) : (
          <Button type="button" disabled={running} onClick={() => setConfirming(true)}>
            {running ? text.running(done, count) : text.button}
          </Button>
        )) : null}
      </CardContent>
    </Card>
  );
}
