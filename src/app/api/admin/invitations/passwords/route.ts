import type { NextRequest } from "next/server";
import { accessListCsv, accessListText } from "@/lib/access-list";
import { todayIsoDate } from "@/lib/calendar";
import { authorizeAdminDownload, csvResponse } from "@/server/csv-download";
import { getClientIp } from "@/server/request";
import { listAccessPasswords } from "@/server/services/invitations";

/**
 * GET /api/admin/invitations/passwords?format=csv|txt – the credentials of every active investor: a CSV for Excel
 * (name, investor ID, password) or a text file with one line each in the owner's format ("Max Muster – 96MM01 –
 * Passwort 96MM01002", the default). Passwords are stored only until the first sign-in.
 */
export async function GET(request: NextRequest) {
  const authorized = await authorizeAdminDownload(request);
  if ("response" in authorized) return authorized.response;
  const { user, i18n } = authorized;
  const text = i18n.messages.invitations.passwordList;
  const format = request.nextUrl.searchParams.get("format") === "csv" ? "csv" : "txt";
  const { rows } = await listAccessPasswords({ adminId: user.id, ipAddress: await getClientIp() }, format);
  const labels = { password: text.passwordWord, signedIn: text.signedIn, none: text.none };
  const fileName = text.fileName(todayIsoDate(), format);
  if (format === "csv") return csvResponse({ fileName, csv: accessListCsv(rows, labels, text.csvHeaders) });
  return new Response(accessListText(rows, labels), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "no-store",
    },
  });
}
