import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import B2BInvoice from "./B2BInvoice";
import B2CInvoice from "./B2CInvoice";
import ThermalInvoice from "./ThermalInvoice";
import { formatTime12Hour } from "../../../utils/date";
import B2BInvoiceTemplate from "./templates/B2BInvoiceTemplate";
import { adaptBillToInvoice } from "./templates/adaptBillData";

jest.mock("zustand/react/shallow", () => ({
  useShallow: (selector) => selector,
}));

jest.mock("../../../store/settingsStore-DB", () => ({
  __esModule: true,
  default: (selector) =>
    selector({
      printerWidth: "80",
      defaultTaxRate: 0,
      receiptHeader: "",
      receiptFooter: "",
      showUpiQr: false,
      termsAndConditions: "",
      showSignature: true,
      gstRegistrationType: "Regular",
      showBankDetails: false,
    }),
}));

jest.mock("../../../store/billTemplateStore", () => ({
    __esModule: true,
    default: (selector) => selector({ itemColumns: [] }),
}));

jest.mock("../../../api/company", () => ({
    fetchFinancialDetailsAPI: jest.fn(),
}));

afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});

function renderInvoiceTimes(createdAt) {
  const bill = {
    bill_type: "B2B",
    invoiceNumber: "INV-TIME-001",
    saleDate: "2020-01-02",
    createdAt,
    Customer: { name: "Customer" },
    totalAmount: 0,
    baseRate: 0,
    roundOff: 0,
  };
  const companies = { legal_name: "Business", financials: {} };

  const b2b = render(
    <B2BInvoice
      bill={bill}
      companies={companies}
      party={{ name: "Customer" }}
      items={[]}
      invoiceLabel="TAX INVOICE"
    />,
  );
  const b2bTime = screen
    .getByText("Invoice Time")
    .nextElementSibling.textContent.replace(/^:\s*/, "");
  b2b.unmount();

  const b2c = render(
    <B2CInvoice
      bill={bill}
      companies={companies}
      party={{}}
      items={[]}
      invoiceLabel="INVOICE"
      partyLabel="Billed To"
    />,
  );
  const b2cTime = screen.getByText("Time:").nextElementSibling.textContent;
  b2c.unmount();

  render(
    <ThermalInvoice
      bill={bill}
      companies={companies}
      party={{}}
      items={[]}
      showActionBar={false}
    />,
  );
  const thermalTime = screen.getByText("Time:").nextElementSibling.textContent;
  cleanup();

  const adapted = adaptBillToInvoice(bill, {}, [], companies);
  render(
    <B2BInvoiceTemplate
      invoice={adapted.invoice}
      company={adapted.company}
    />,
  );
  const modernB2bTime = screen
    .getByText("Invoice Time")
    .nextElementSibling.textContent;

  return { b2bTime, b2cTime, thermalTime, modernB2bTime };
}

describe("sale invoice time display", () => {
  beforeEach(() => {
    jest.spyOn(console, "log").mockImplementation(() => {});
  });

  test("uses the same time-only 12-hour value in B2B, B2C, and thermal invoices", () => {
    const createdAt = new Date(2020, 0, 2, 8, 30).toISOString();
    const expected = formatTime12Hour(createdAt);

    expect(renderInvoiceTimes(createdAt)).toEqual({
      b2bTime: expected,
      b2cTime: expected,
      thermalTime: expected,
      modernB2bTime: expected,
    });
    expect(expected).toMatch(/^\d{2}:\d{2} (AM|PM)$/);
  });

  test.each([undefined, null, "", "invalid-created-at"])(
    "shows a placeholder without using the current time for createdAt=%s",
    (createdAt) => {
      expect(renderInvoiceTimes(createdAt)).toEqual({
        b2bTime: "—",
        b2cTime: "—",
        thermalTime: "—",
        modernB2bTime: "—",
      });
    },
  );
});
