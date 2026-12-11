import { cn } from "@/lib/cn";

// The placeholders the system fills in; split() with this capturing group puts each one at an odd index.
const PLACEHOLDERS = /(\[(?:Name|ID|Passwort)\])/g;

/** An email template as the investor will read it, with the parts the system fills in for each investor marked. */
export function TemplatePreview({ subject, body, subjectLabel, className }: { subject: string; body: string; subjectLabel: string; className?: string }) {
  return (
    <div className={cn("rounded-lg border border-line bg-raised p-4", className)}>
      <p className="text-sm text-muted">
        {subjectLabel}: <span className="font-semibold text-fg"><Marked text={subject} /></span>
      </p>
      <pre className="mt-3 font-sans text-sm leading-relaxed break-words whitespace-pre-wrap text-fg">
        <Marked text={body} />
      </pre>
    </div>
  );
}

function Marked({ text }: { text: string }) {
  return text.split(PLACEHOLDERS).map((piece, index) =>
    index % 2 === 1 ? (
      <mark key={index} className="rounded-md bg-accent-400/12 px-1.5 py-0.5 font-semibold text-accent-400 ring-1 ring-accent-400/25">{piece}</mark>
    ) : (
      piece
    ),
  );
}
