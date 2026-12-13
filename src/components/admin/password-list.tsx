"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { inputStyles } from "@/components/ui/form-field";
import { Icon } from "@/components/ui/icon";
import { Table, TableBody, TableCell, TableHeaderCell } from "@/components/ui/table";
import { showToast } from "@/components/ui/toaster";
import { useMessages } from "@/i18n/client";
import { accessListLine, matchesAccessSearch, type AccessListRow } from "@/lib/access-list";
import { cn } from "@/lib/cn";

/**
 * The password list: one row per investor, searchable. Copy and download give the shown rows as lines in the owner's
 * format ("Max Muster – 96MM01 – Passwort 96MM01002").
 */
export function PasswordList({ rows, fileName }: { rows: AccessListRow[]; fileName: string }) {
  const text = useMessages().invitations.passwordList;
  const [filter, setFilter] = useState("");
  const shown = rows.filter((row) => matchesAccessSearch(row, filter));
  const labels = { password: text.passwordWord, signedIn: text.signedIn, none: text.none };
  const lines = shown.map((row) => accessListLine(row, labels));
  const withPassword = rows.filter((row) => row.password).length;
  const signedIn = rows.filter((row) => !row.password && row.signedIn).length;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      showToast({ tone: "success", message: text.copied(lines.length) });
    } catch {
      showToast({ tone: "warning", message: text.copyFailed });
    }
  };
  const download = () => {
    // With a byte order mark, so Windows editors read the dashes and umlauts as UTF-8.
    const url = URL.createObjectURL(new Blob([`﻿${lines.join("\r\n")}\r\n`], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Card>
      <div className="flex flex-col gap-3 border-b border-line p-4">
        <p className="text-sm text-muted">{text.counts(withPassword, signedIn, rows.length - withPassword - signedIn)}</p>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            aria-label={text.search}
            placeholder={text.search}
            className={cn(inputStyles, "w-full sm:w-56")}
          />
          <Button variant="secondary" disabled={lines.length === 0} onClick={copy}>
            <Icon name="copy" className="size-4" />
            {text.copy(lines.length)}
          </Button>
          <Button variant="secondary" disabled={lines.length === 0} onClick={download}>
            <Icon name="download" className="size-4" />
            {text.download}
          </Button>
        </div>
      </div>
      {shown.length === 0 ? (
        <p className="p-5 text-sm text-muted">{text.empty}</p>
      ) : (
        <Table>
          <thead>
            <tr>
              <TableHeaderCell>{text.columnName}</TableHeaderCell>
              <TableHeaderCell>{text.columnId}</TableHeaderCell>
              <TableHeaderCell>{text.columnPassword}</TableHeaderCell>
            </tr>
          </thead>
          <TableBody>
            {shown.map((row) => (
              <tr key={row.investorCode}>
                <TableCell className="font-medium text-fg">{row.fullName}</TableCell>
                <TableCell className="reference text-sm text-muted">{row.investorCode}</TableCell>
                <TableCell>
                  {row.password ? (
                    <span className="reference text-sm font-medium text-fg select-all">{row.password}</span>
                  ) : (
                    <span className="text-sm text-subtle">{row.signedIn ? text.signedIn : text.none}</span>
                  )}
                </TableCell>
              </tr>
            ))}
          </TableBody>
        </Table>
      )}
    </Card>
  );
}
