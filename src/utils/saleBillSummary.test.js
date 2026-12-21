import { summarizeSaleBills } from "./saleBillSummary";

describe("summarizeSaleBills", () => {
  test("excludes cancelled invoices from sales totals and counts", () => {
    const summary = summarizeSaleBills([
      { totalAmount: 1000, paymentStatus: "Paid" },
      { totalAmount: 35, paymentStatus: "Cancelled" },
    ]);

    expect(summary).toEqual({
      totalSales: 1000,
      unpaidCount: 0,
      invoiceCount: 1,
    });
  });

  test("excludes cancelled unpaid invoices from the pending count", () => {
    const summary = summarizeSaleBills([
      { totalAmount: 75, paymentStatus: "Unpaid" },
      { totalAmount: 35, paymentStatus: " cancelled " },
    ]);

    expect(summary).toEqual({
      totalSales: 75,
      unpaidCount: 1,
      invoiceCount: 1,
    });
  });
});
