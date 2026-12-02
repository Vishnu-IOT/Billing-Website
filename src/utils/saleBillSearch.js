export function matchesSaleBillSearch(bill, search) {
  const query = String(search || "").trim().toLowerCase();
  if (!query) return true;

  const textFields = [
    bill?.Party?.name,
    bill?.Customer?.name,
    bill?.customer?.name,
    bill?.invoiceNumber,
    bill?.invoiceNo,
  ];
  if (
    textFields.some((value) =>
      String(value || "").toLowerCase().includes(query),
    )
  ) {
    return true;
  }

  const queryDigits = query.replace(/\D/g, "");
  const phoneFields = [
    bill?.Customer?.phone,
    bill?.customer?.phone,
    bill?.customerPhone,
    bill?.Party?.phone,
    bill?.phone,
  ];
  return phoneFields.some((value) => {
    const phone = String(value || "").toLowerCase();
    return (
      phone.includes(query) ||
      (queryDigits.length > 0 && phone.replace(/\D/g, "").includes(queryDigits))
    );
  });
}
