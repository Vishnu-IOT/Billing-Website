import { matchesSaleBillSearch } from "../../utils/saleBillSearch";

describe("matchesSaleBillSearch", () => {
  const bill = {
    invoiceNumber: "INV-2026-0042",
    Party: { name: "Acme Traders", phone: "+91 98765 43210" },
    Customer: { name: "Priya Devi", phone: "9876543210" },
  };

  test.each([
    ["party name", "acme", true],
    ["customer name", "PRIYA", true],
    ["customer phone digits", "9876543210", true],
    ["formatted phone digits", "+91 98765", true],
    ["invoice number", "0042", true],
    ["unknown text", "unknown", false],
  ])("matches %s", (_description, query, expected) => {
    expect(matchesSaleBillSearch(bill, query)).toBe(expected);
  });

  test("matches an empty query and trims surrounding whitespace", () => {
    expect(matchesSaleBillSearch(bill, "   ")).toBe(true);
    expect(matchesSaleBillSearch(bill, "  priya  ")).toBe(true);
  });
});
