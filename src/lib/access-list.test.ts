import { describe, expect, it } from "vitest";
import { accessListCsv, accessListLine, accessListText, matchesAccessSearch } from "./access-list";

const labels = { password: "Password", signedIn: "already signed in, password no longer stored", none: "no password yet" };

describe("accessListLine", () => {
  it("writes the owner's format", () => {
    expect(accessListLine({ fullName: "Max Muster", investorCode: "96MM01", password: "96MM01002", signedIn: false }, labels))
      .toBe("Max Muster – 96MM01 – Password 96MM01002");
    expect(accessListLine({ fullName: "Peter Client ", investorCode: "96PK02", password: "96PK02003", signedIn: false }, labels))
      .toBe("Peter Client – 96PK02 – Password 96PK02003");
  });

  it("says why a line has no password", () => {
    expect(accessListLine({ fullName: "Max Muster", investorCode: "96MM01", password: null, signedIn: true }, labels))
      .toBe("Max Muster – 96MM01 – already signed in, password no longer stored");
    expect(accessListLine({ fullName: "Max Muster", investorCode: "96MM01", password: null, signedIn: false }, labels))
      .toBe("Max Muster – 96MM01 – no password yet");
  });
});

describe("matchesAccessSearch", () => {
  const row = { fullName: "Max Muster", investorCode: "96MM01", password: "96MM01002", signedIn: false };

  it("finds by part of the ID or the name, ignoring case", () => {
    expect(matchesAccessSearch(row, "96mm")).toBe(true);
    expect(matchesAccessSearch(row, " muster ")).toBe(true);
    expect(matchesAccessSearch(row, "")).toBe(true);
    expect(matchesAccessSearch(row, "96PK")).toBe(false);
  });

  it("never searches the password", () => {
    expect(matchesAccessSearch({ ...row, password: "SECRET123" }, "secret")).toBe(false);
  });
});

describe("the downloads", () => {
  const rows = [
    { fullName: "Max Muster", investorCode: "96MM01", password: "96MM01002", signedIn: false },
    { fullName: "Peter Client", investorCode: "96PK02", password: null, signedIn: true },
  ];

  it("writes the text file as one line per investor", () => {
    expect(accessListText(rows, labels)).toBe(
      "\uFEFFMax Muster – 96MM01 – Password 96MM01002\r\nPeter Client – 96PK02 – already signed in, password no longer stored\r\n",
    );
  });

  it("writes the CSV with name, ID and password for Excel", () => {
    expect(accessListCsv(rows, labels, ["Name", "Investor ID", "Password"])).toBe(
      "\uFEFFName;Investor ID;Password\r\nMax Muster;96MM01;96MM01002\r\nPeter Client;96PK02;already signed in, password no longer stored\r\n",
    );
  });
});
