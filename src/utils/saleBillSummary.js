export const getBillPayableAmount = (bill) => {
  const payable = Number(bill?.finalPayableAmount);
  return Number.isFinite(payable) ? payable : Number(bill?.totalAmount) || 0;
};

export function summarizeSaleBills(bills) {
  const activeBills = (Array.isArray(bills) ? bills : []).filter(
    (bill) =>
      String(bill?.paymentStatus || "")
        .trim()
        .toLowerCase() !== "cancelled",
  );

  return {
    totalSales: activeBills.reduce(
      (total, bill) => total + getBillPayableAmount(bill),
      0,
    ),
    unpaidCount: activeBills.filter(
      (bill) => bill.paymentStatus?.toLowerCase() === "unpaid",
    ).length,
    invoiceCount: activeBills.length,
  };
}
