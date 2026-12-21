import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import B2BInvoice from "./B2BInvoice";

jest.mock("zustand/react/shallow", () => ({
  useShallow: (selector) => selector,
}));

jest.mock("../../../store/settingsStore-DB", () => ({
  __esModule: true,
  default: (selector) =>
    selector({
      gstRegistrationType: "Regular",
      termsAndConditions: "",
      showBankDetails: false,
      showUpiQr: false,
      showSignature: false,
    }),
}));

describe("B2BInvoice item table", () => {
  test("uses the company logo URL before the local public fallback", () => {
    const { rerender } = render(
      <B2BInvoice
        bill={{ totalAmount: 0 }}
        companies={{
          logo_url: "https://example.com/company-logo.png",
          logo: "https://example.com/legacy-logo.png",
          financials: {},
        }}
        party={{}}
        items={[]}
      />,
    );

    const logo = screen.getByRole("img", { name: "Company logo" });
    expect(logo.getAttribute("src")).toBe(
      "https://example.com/company-logo.png",
    );

    fireEvent.error(logo);
    expect(logo.getAttribute("src")).toContain("logo01.png");

    rerender(
      <B2BInvoice
        bill={{ totalAmount: 0 }}
        companies={{ financials: {} }}
        party={{}}
        items={[]}
      />,
    );
    expect(
      screen.getByRole("img", { name: "Company logo" }).getAttribute("src"),
    ).toContain("logo01.png");
  });

  test("retains the original B2B item table columns and values", () => {
    render(
      <B2BInvoice
        bill={{
          invoiceNumber: "B2B-001",
          totalAmount: 120,
          baseRate: 100,
          tax: 20,
          roundOff: 0,
        }}
        companies={{ legal_name: "Test Store", financials: {} }}
        party={{}}
        items={[
          {
            productName: "Sample Product",
            quantity: 2,
            price: 60,
            priceType: "WITH_GST",
            mrp: 60,
            discountPercentage: 10,
            discountAmount: 10,
            Product: { name: "Sample Product", HSNCode: "1234" },
            afterDiscount: 90,
            netRate: 108,
            taxPercentage: 20,
            taxAmount: 18,
          },
        ]}
      />,
    );

    const table = screen.getAllByRole("table")[0];
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((header) => header.textContent),
    ).toEqual([
      "Sr.",
      "Item Description",
      "HSN/SAC",
      "Qty",
      "Unit",
      "Base Rate",
      "Disc. %",
      "Disc. Amt.",
      "Tax %",
      "Tax Amt.",
      "Net Rate (₹)",
      "Total (₹)",
    ]);

    const itemRow = within(table).getAllByRole("row")[1];
    expect(within(itemRow).getByText("Sample Product")).toBeTruthy();
    expect(within(itemRow).getByText(/MRP:/).parentElement.textContent).toContain(
      "60.00",
    );
    expect(within(itemRow).getByText("1234")).toBeTruthy();
    expect(within(itemRow).getByText("PCS")).toBeTruthy();
    expect(within(itemRow).getByText("50.00")).toBeTruthy();
    expect(within(itemRow).getByText("2")).toBeTruthy();
    expect(within(itemRow).getByText("10.00 %")).toBeTruthy();
    expect(within(itemRow).getByText("10.00")).toBeTruthy();
    expect(within(itemRow).getByText("20%")).toBeTruthy();
    expect(within(itemRow).getByText("18")).toBeTruthy();
    expect(within(itemRow).getByText("54.00")).toBeTruthy();
    expect(within(itemRow).getByText("108.00")).toBeTruthy();
  });
});
