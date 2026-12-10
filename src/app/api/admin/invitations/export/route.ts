import type { NextRequest } from "next/server";
import { todayIsoDate } from "@/lib/calendar";
import { authorizeAdminDownload, csvResponse } from "@/server/csv-download";
import { getClientIp } from "@/server/request";
import { exportInvitationCsv } from "@/server/services/invitations";

/** GET /api/admin/invitations/export – every active investor's ID, name, email, first password and status, as CSV. */
export async function GET(request: NextRequest) {
  const authorized = await authorizeAdminDownload(request);
  if ("response" in authorized) return authorized.response;
  const { user, i18n } = authorized;
  const text = i18n.messages.invitations;
  const csv = await exportInvitationCsv(
    { adminId: user.id, ipAddress: await getClientIp() },
    { ...text.status, headers: text.csvHeaders, formatDate: (date) => i18n.format.dateTime(date) },
  );
  return csvResponse({ fileName: `zugangsdaten-${todayIsoDate()}.csv`, csv });
}
