import type { NextRequest } from "next/server";
import { accessListLine } from "@/lib/access-list";
import { todayIsoDate } from "@/lib/calendar";
import { authorizeAdminDownload } from "@/server/csv-download";
import { getClientIp } from "@/server/request";
import { listAccessPasswords } from "@/server/services/invitations";

/**
 * GET /api/admin/invitations/passwords – the credentials as a text file, one line per active investor in the owner's
 * format ("Max Muster – 96MM01 – Passwort 96MM01002"). Passwords are stored only until the first sign-in.
 */
export async function GET(request: NextRequest) {
  const authorized = await authorizeAdminDownload(request);
  if ("response" in authorized) return authorized.response;
  const { user, i18n } = authorized;
  const text = i18n.messages.invitations.passwordList;
  const { rows } = await listAccessPasswords({ adminId: user.id, ipAddress: await getClientIp() }, "downloaded");
  const labels = { password: text.passwordWord, signedIn: text.signedIn, none: text.none };
  // With a byte order mark, so Windows editors read the dashes and umlauts as UTF-8.
  const body = `﻿${rows.map((row) => accessListLine(row, labels)).join("\r\n")}\r\n`;
  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="${text.fileName(todayIsoDate())}"`,
      "Cache-Control": "no-store",
    },
  });
}
