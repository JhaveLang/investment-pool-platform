import "server-only";
import { sql } from "drizzle-orm";
import { deposits } from "@/server/db/schema";

/**
 * A booked deposit enters the system only once the investor reports it sent ("Ich habe das Geld überwiesen"; owner,
 * 18.12.2026): until then it is no open deposit for the team, the reports or the statements, only on the investor's
 * own deposit list, where they can finish it.
 */
export const reportedOrDecided = sql`not (${deposits.status} = 'pending' and ${deposits.paymentReportedAt} is null)`;
