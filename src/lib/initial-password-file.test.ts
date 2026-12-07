import { expect, it } from "vitest";
import { initialPasswordFor } from "./initial-password-file";

it("selects only the exact investor from the issued CSV, preserving case and leading zeros", () => {
  const csv = "\uFEFFInvestor ID,Initial password\r\n01AB02,Test-Secret_1234\r\n02CD03,Another-Secret\r\n";
  expect(initialPasswordFor(csv, "01AB02")).toBe("Test-Secret_1234");
  expect(initialPasswordFor(csv, "1AB02")).toBeNull();
  expect(initialPasswordFor(csv, "03AB02")).toBeNull();
});
it("rejects ambiguous or malformed handoffs", () => {
  const csv = "Investor ID,Initial password\n01AB02,Test-Secret_1234";
  expect(initialPasswordFor(csv + "\n01AB02,Another-Secret", "01AB02")).toBeNull();
  expect(initialPasswordFor(csv + ",more", "01AB02")).toBeNull();
  expect(initialPasswordFor(csv.replace("Initial password", "Name"), "01AB02")).toBeNull();
});
