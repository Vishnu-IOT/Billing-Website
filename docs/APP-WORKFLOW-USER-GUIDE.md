# Store Management App — Navigation and Workflow Guide

This guide explains how to move through the current BillFlow frontend, what
each page is for, and the usual steps for common work. It was checked against
the frontend route map and the locally available backend documentation. Your
account's permissions determine which menu entries and actions are visible.

This is a user workflow guide, not a complete list of every form field or
backend API. For deeper operational details, follow the linked guides in
[Related workflow guides](#related-workflow-guides).

## 1. How to navigate

### Desktop

- Use the left **Main Menu** to open a page. Click **Documents** to expand its
  document-type submenu.
- Use the arrow control above the menu to collapse or expand the sidebar.
- The top bar shows the signed-in user and role. The settings icon opens
  **Settings** when your account has access; **Logout** ends the session.
- The sidebar can be hidden on focused screens such as the B2C POS and document
  editor. Use that screen's **Back** action to return to its list.

### Mobile

- The bottom bar provides shortcuts to **Home**, **POS Billing**, **Products**,
  **Sales**, **Purchase**, and **Customers**, when permitted.
- Tap **More** for additional pages. The entries in this menu are also
  permission-filtered.
- Some management pages are easier to use on desktop; the POS screen is
  designed to be usable without the sidebar.

### Pages and destinations

The app uses hash-based routes. The route column is useful when sharing a
navigation destination within the same app; the normal way to move around is
to click the named menu item.

| Menu or page | Destination | What it is for |
| --- | --- | --- |
| Dashboard | `#dashboard` | At-a-glance business and stock metrics. |
| POS Billing | `#sales?type=B2C` | Fast retail checkout and customer billing. |
| Sales | `#sales` | B2B/B2C invoice register, invoice actions, and new invoices. |
| B2C Sales Return | `#documents?type=SALES_RETURN` | Find a B2C receipt, assess returned goods, and issue store credit. |
| Parties | `#parties` | Shared customer/vendor business records and transaction history. |
| Categories | `#categories` | Organize catalog products into categories. |
| Brands | `#brands` | Maintain product brand records. |
| Products | `#products` | Create and maintain catalog products and inspect product history. |
| Offers | `#offers` | Configure regular offers that the backend evaluates at checkout. |
| Purchase | `#purchases` | Supplier purchase bills and received inventory. |
| Purchase Returns | `#purchase-returns` | Return goods against an original supplier bill. |
| Sale Order | `#documents?type=SALES_ORDER` | Create and manage sales orders; eligible documents can be converted to invoices. |
| Purchase Order | `#documents?type=PURCHASE_ORDER` | Create and manage purchase orders; eligible documents can be converted to purchase bills. |
| Quotation | `#documents?type=QUOTATION` | Prepare a customer quotation and convert it to a sale invoice where allowed. |
| Proforma Invoice | `#documents?type=PROFORMA` | Prepare a proforma document. |
| Delivery Challan | `#documents?type=DELIVERY_CHALLAN` | Record a delivery document. |
| Credit Note / Sales Return | `#documents?type=CREDIT_NOTE` | Maintain a credit-note document. The dedicated B2C return workflow is separate. |
| Debit Note / Purchase Return | `#documents?type=DEBIT_NOTE` | Maintain a debit-note document. The dedicated purchase return workflow is separate. |
| Compliance Hub | `#compliance` | Review generated e-Invoices and e-Way Bills and their statuses. |
| Inventory Management | `#inventory` | Review raw materials and finished goods, product batches, packing, and related setup. |
| Customers | `#customers` | Search POS customers and manage point redemption from a customer's Rewards action. |
| Reports | `#reports-hub` | Select and view business, inventory, party, GST, and other reports. |
| Adjust Items | `#adjust-items` | Bulk-adjust eligible product prices, manage batches, and print barcode labels. |
| Payment In | `#payment-in` | Record customer receipts against sales invoices. |
| Payment Out | `#payment-out` | Record supplier payments against purchase bills. |
| Shift Management | `#shift-management` | Review POS shift history and cash reconciliation. |
| Quick Sale Review | `#quick-sales` | Review unregistered POS items, verify GST, and map aliases to catalog items. |
| Company | `#company` | Maintain the legal and display identity of the business. |
| Financial Details | `#financials` | Maintain tax registrations and bank details. |
| Financial Accounting | `#accounting` | Review accounting summaries, accounts, and manual journal vouchers. |
| User Management | `#user-management` | Add, edit, and remove company staff and assign available roles. |
| Roles & Permissions | `#roles` | Read the fixed company roles and their permissions. This page is read-only. |
| Settings | `#settings` | Configure billing, tax, loyalty, payments, POS, templates, counters, and audit-log views. |
| Expenses | `#expenses` | Review the expenses log when available to your account. |
| Analytics | `#analytics` | View the analytics dashboard when available to your account. |

Some report shortcuts also have their own destinations, such as `#sale-report`,
`#purchase-report`, `#stock-report`, `#gstr1-report`, and `#gstr3b-report`.
The **Reports** hub is the main place to choose from the complete report list.

## 2. Recommended first-time setup

1. **Company identity:** open **Company** and save the legal/display name,
   contact, address, and business details used by the app.
2. **Tax and bank details:** open **Financial Details** and save GST/PAN and
   bank information needed by invoices and accounting.
3. **Business defaults:** open **Settings** and review invoice numbering,
   tax/GST, payment defaults, loyalty, receipt/printing options, and bill
   templates. Save changes in the relevant tab.
4. **Access:** use **User Management** to add staff and assign an available
   role. Use **Roles & Permissions** to inspect what those fixed roles permit;
   permissions cannot be edited on that page.
5. **Catalog structure:** add **Categories** and **Brands** before building a
   large product catalog, if those classifications are useful.
6. **Products and suppliers:** create products in **Products** and create
   supplier/customer business records in **Parties**.
7. **Opening or received stock:** record stock through a purchase bill or the
   product's supported batch workflow so the stock is traceable.
8. **Checkout:** open **POS Billing**, select a product, verify its quantity
   and price, then proceed to payment.

## 3. Main operating workflows

### A. Retail checkout (B2C POS)

1. Click **POS Billing**. The POS opens in a focused layout.
2. Scan a barcode or search by product name, SKU, or barcode. Select a result
   to add it to the cart. For batch-tracked items, review the selected batch
   and its available quantity/price.
3. Edit quantity or line discount in the cart. Use the customer phone/name
   fields if the sale should be associated with a customer. Loyalty balance
   and tier appear when a customer is identified.
4. For an item that is not yet a registered product, use the POS Quick Sale
   entry when it is offered. These lines are reviewed separately and are not
   normal catalog stock.
5. Review the cart, item offers, bill discount, tax, round-off, and payable
   total. Promotion eligibility and final offer treatment are checked by the
   backend at checkout.
6. Click **Proceed to Pay** (or press `F8`), choose the payment method, enter
   the tender amount(s), and confirm the sale. The configured receipt/thermal
   printing behavior runs after the save.
7. Use **Hold** to save an unfinished cart and resume it later. **New / Void**
   clears the current bill after confirmation when required.
8. Use the shift control in the POS to start a shift (count opening cash) or
   close an active shift (count closing cash).

Useful keyboard controls: `F2` search, `F3` first line discount, `F4` customer
phone, `F5` first line quantity, `F6` customer name, `F8` checkout, `F9` new
bill, `F10` hold/resume, and `Esc` close/back. See
[POS Keyboard Shortcuts](./POS-KEYBOARD-SHORTCUTS.md).

### B. B2B invoice or invoice-register work

1. Open **Sales** to see the invoice register. Use the date filter and search
   box to find invoices by party/customer or invoice number.
2. Click **+ B2B Invoice** to open the standard invoice form, or **+ B2C
   Invoice** to open the POS form.
3. Complete the party/customer, invoice date/number, product lines, quantities,
   pricing, discounts, GST, and payment details shown by that form.
4. Save the invoice. The saved invoice is available in the register.
5. In a row's **⋯** menu, choose **Preview & Print**, **Share via WhatsApp**,
   **Edit**, or **Delete** as applicable. Deleting is destructive and requires
   confirmation.
6. For a B2C return, use **B2C Sales Return**, not invoice editing: find the
   original invoice, choose item/quantity/condition, and save the return for
   store credit.

### C. Purchase and stock receipt

1. Open **Purchase** and select **+ New Purchase Bill**.
2. Select the supplier and enter the supplier bill/date details. Add purchased
   products and enter billed (paid) quantity, any free quantity, prices,
   discounts, GST/tax treatment, batch details, expiry dates, and payment
   details as applicable.
3. Review the calculated bill total and save. Paid quantity controls the bill
   amount; paid plus free quantity is received into stock.
4. The purchase register supports date filtering and search by supplier or bill
   number. Use the row's **⋯** menu to edit or delete where available.
5. After a successful save, refreshed product/batch data is used by the
   frontend so later sales can use current stock and batch prices.

For detailed amount math, see [Purchase Bill Calculation](./PURCHASE-BILL-CALCULATION.md).

### D. Purchase return and supplier credit

1. Open **Purchase Returns** and start a new return/debit note.
2. Select the supplier, then the original purchase invoice. The page loads the
   original purchase lines and batches.
3. For each line to return, choose **Good**, **Damaged**, or **Expired**, then
   enter a quantity within the remaining returnable amount and available
   condition stock.
4. Review the calculated debit-note summary, reason, and notes; then click
   **Save Debit Note**.
5. If the return creates supplier credit, use the supplier-credit action to
   select an open bill from that supplier and apply the credit amount.

### E. Customer receipt or supplier payment

1. Open **Payment In** for customer receipts or **Payment Out** for supplier
   payments.
2. Click **Create Payment In** or **Create Payment Out**.
3. Select the party, then the unpaid/partially paid invoice. The remaining
   balance is used to prefill the amount; choose full or partial payment as
   appropriate.
4. Select payment method, date/number, and enter the reference (for example
   UTR, cheque, or transaction ID) when available. Save the payment.
5. Use date filters, status controls, and search to review recorded payments.
   The linked invoice payment status is updated from the amount paid.

### F. Product maintenance, batches, and labels

**Products** is the catalog and product-detail workspace:

1. Click **+ Add Product** to create a catalog item; select a product from the
   left list to open its details and history.
2. Use the search field to find a product by name, SKU, or HSN. Product detail
   shows key identity/pricing/stock information and available transaction or
   batch history.
3. Use **Adjust Items** for bulk price maintenance. Search/filter the list,
   edit the fields that are enabled, then click **Save Changes**. Use **Discard
   Changes** to abandon unsaved edits.
4. Select one or more products with the label checkboxes and click **Print
   Selected** (or use an individual row's print action). In the print dialog,
   choose the product's batch when more than one eligible batch exists, set
   copies, preview, and print.
5. Open **Batches** for one product to review batch/expiry information and
   perform supported batch actions.

The label uses the selected batch's price/tax data. Available stock is shown
for batch selection, not printed on the label. See
[Barcode Label Printing Flow](./BARCODE-LABEL-PRINTING-FLOW.md).

### G. Raw material, finished product, and packing workflow

The **Inventory Management** menu currently opens the product-inventory
workspace (`ProductInventoryHub`):

- The main view summarizes products, raw-material stock, finished-product
  stock, low-stock products, and batches nearing expiry. Filter by product
  type, status, category, or brand; search by name, SKU, or barcode.
- Select a product to open its detail view. Its sub-tabs include **Overview**,
  **Batches**, **Packing History**, and **Linked Products**.
- Click **Product Setup** to configure raw material, finished-product, and
  packing relationships. **Back to Inventory** returns to the main list.
- Click **Create Packing** (or a selected product's **Create Packing / Pack
  New Batch**) to prepare a packing operation. Choose the raw material and
  source batch, specify outputs and quantities, enter required pricing/expiry
  details, review material consumption/wastage, and confirm.
- Click **Packing History** to inspect saved operations. A supported
  cancellation/reversal is available from the relevant operation details.

**Navigation limitation:** the app's `#inventory` route currently renders the
product-inventory workspace. The separate multi-warehouse hub component in the
source is not the component mounted at that route, so do not expect warehouse,
transfer, or warehouse-ledger tabs to appear from the current Inventory menu.
Those are distinct backend/source capabilities and are not described here as
available user navigation.

### H. Quick Sale review

1. A cashier may enter an unregistered item during POS checkout using the
   Quick Sale flow.
2. An authorized reviewer opens **Quick Sale Review** and selects a review
   tab, then searches/filters aliases or sales records.
3. Open an alias to review its saved sales and audit history.
4. Depending on permission, verify the GST rate/HSN, map the alias to a
   registered product and batch, mark it reviewed, or unlink a mapping with a
   reason.
5. Mapping is an inventory-affecting administrative action; review the
   selected batch and confirmation before saving.

See [Quick Sale Workflow](./QUICK-SALE-WORKFLOW.md) for what gets stored and
how Quick Sale differs from registered product stock.

## 4. Page-by-page reference

### Dashboard

The dashboard is the landing page after login. It shows current-month sales,
purchases, gross profit, inventory value, and today's sales, plus charted sales
and purchases. It also derives low-stock products from the loaded product
catalog. Treat it as a summary; use **Reports** for filtered registers and
underlying rows.

### Parties

The left pane searches parties by name, phone, or GST. Select a party to see its
profile. **Add Party** opens the create form; **Edit** updates the selected
record; **Delete** asks for confirmation. The right pane includes combined
sales/purchase history with **All Invoices**, **Sales**, and **Purchase**
filters. This shared business-party list is distinct from the POS **Customers**
list.

### Categories and Brands

Each page is a master-data manager. Use its add/create action to create a
classification; select an existing record to view/edit it and use the provided
delete action where available. Categories and brands are then selectable when
products are created and are useful in catalog filters and reports.

### Customers

This is a searchable directory of customers created through POS/billing. Search
by name or phone. The table shows loyalty points and the calculated tier.
Click **Rewards** on a row to open the loyalty redemption flow. The page is not
the same as **Parties** and does not provide a general customer-creation form.

### Documents

Open **Documents** and choose a type from the sidebar submenu. Use **New
[document type]** to create, then search/filter by party, date, and status.
The row's **⋯** menu provides **Edit**, **Preview / Print**, and **Delete**;
convertible documents can also show **Convert to Invoice** until converted.
Conversion sends the user to the corresponding sale/purchase invoice flow.

Document types include quotation, sales order, purchase order, proforma
invoice, delivery challan, credit note, and debit note. **B2C Sales Return**
and **Purchase Returns** have dedicated inventory/settlement workflows, so use
those menu items for actual returns rather than creating a generic note by
mistake.

### Offers

Click **New offer** to open the offer form. Set a name and offer type, select
whether it applies to a product or category, choose the target, and optionally
restrict a product offer to eligible batches. Then set the type-specific
quantity/discount/price/gift fields, eligible bill type, priority, date range,
and active status. Click **Create offer**; edit with the pencil action.
**Activate / Deactivate** changes whether checkout may use it. **Archive**
removes it from active offer management after confirmation while preserving
historical sale records. **Refresh** reloads the offer list.

Available offer types in the form are Buy X Get Y Free, Buy X Get Y Free
(Fixed), Buy N Get M Free, Percentage Discount, Flat Discount, Special Price,
and Free Gift. The POS displays a promotion preview, but the backend rechecks
eligibility and final amounts at checkout.

### Reports

Open **Reports** and choose a report from its grouped internal picker (or the
mobile selector). Use the report's filter/search controls, apply the requested
period or other criteria, and inspect summary cards and rows. Some reports
support sorting, expandable details, and export actions. A party statement
requires selecting a party.

The current report picker includes:

- **Sales:** Sales Report, User/Rep Report, Sales by Party, Sales by User,
  Sales by Item, Item Sales by User, Item Sales by Party.
- **Purchase:** Purchase Report, Purchase by Party, Purchase by Item.
- **Inventory:** Stock Report, Stock Summary.
- **GST:** GSTR-1 Report, GST 1 Sales Excel Template, GST 2 Purchase Excel
  Template, GSTR-3B Report, GST-2 Purchase Tax Summary.
- **Party:** Party-wise Outstanding, Customer Statement.
- **Category / Brand:** Category Report, Brand Report.
- **Other Reports:** Sales Return Report, Purchase Return Report, Expiry
  Products Report, Redeemed Loyalty Points Report.

### Compliance Center

Use the **e-Invoices** and **e-Way Bills** tabs to review generated records.
Search by IRN, EWB number, or invoice number; **Refresh** reloads the records.
Use **Cancel** for an eligible record and confirm. This page is a register;
generation is started from a supported invoice preview and depends on backend
and tax-portal configuration.

### Shift Management

Use the page filters to choose date, employee, or status, then click **Apply
Filters**. The table shows open/closed shifts and cash reconciliation. Open a
row's details action for the shift snapshot. **Export CSV** downloads the
currently fetched shifts. Cashiers start and close their own shift from the
POS shift control; see [POS Shift Management](./POS-SHIFT-MANAGEMENT.md).

### Company and Financial Details

- **Company** stores the legal/display business identity and address/contact
  information used by the application.
- **Financial Details** stores tax registrations and bank-account details.
  Complete validation errors before clicking **Save Financial Details**.

These pages contain sensitive business data; use them only when authorized.

### Financial Accounting

The accounting workspace provides high-level revenue, expense, asset,
liability, and equity summaries. Its account tools are used to maintain the
chart of accounts and post a manual journal voucher. Review debit/credit totals
and account selections carefully before posting; this is a financial record,
not a draft note.

### User Management and Roles & Permissions

- In **User Management**, use **Add User** to open staff registration. Search
  by name/email/phone. Row actions edit or delete staff, subject to your
  permissions. The form assigns one of the roles available to the company.
- In **Roles & Permissions**, search and select a role to read its permission
  matrix. Role definitions and permission checkboxes are intentionally
  read-only in this UI.

The visible menu is permission-filtered, and page/API guards apply additional
checks. If a menu entry or action is missing, ask an administrator to review
your assigned role rather than using another account.

### Settings

Open **Settings** and select a left-hand tab; save within that tab:

| Tab | What it controls |
| --- | --- |
| Invoice & Billing | Numbering, due-day/date defaults, invoice terms, and related billing defaults. |
| Tax & GST | Registration scheme, default tax rate/mode, and HSN-related settings. |
| Loyalty Points | Loyalty earning and redemption rules. |
| Payments | Default payment method/terms and party credit defaults. |
| POS & Printing | Receipt width/text, product-grid display, auto-print, barcode scanner, camera scanner, and receipt GST display. |
| POS Counters | Counter name, assigned staff, and active/inactive status. |
| Bill Templates | Invoice template and item-column preview/settings. |
| Audit Logs | Search or review recorded administrative activity. |

The Settings panel also links to **Company Profile** and **User Management**.

### Expenses and Analytics

**Expenses** is an expense log/report page. **Analytics** shows higher-level
trends such as weekly sales, peak billing hours, and top-selling products.
These pages may be absent from the desktop sidebar but can appear in the mobile
**More** menu when the account has the corresponding permission.

## 5. Important behavior and limitations

- Menu visibility is based on the signed-in user's permissions. A page may
  also have a role or permission guard after navigation.
- The frontend submits transactions to the backend; the backend is the source
  of truth for saved invoices, stock validation, batch allocation, payment
  status, and offer eligibility.
- A purchase receipt updates product stock and creates/updates batch records.
  Do not treat an aggregate product quantity as a substitute for choosing the
  correct batch when the form requires batch selection.
- Quick Sale lines are not regular catalog products until an authorized
  reviewer maps the alias. Their history remains separate from registered
  product batches.
- The forgot-password control on the current login view does not start a
  password-reset workflow. Staff onboarding is performed by an authorized
  user through **User Management**.
- The **Inventory Management** route is wired to the product inventory and
  packing workspace. The separate warehouse/transfer component is not
  currently mounted from the main navigation.
- Actual printer output depends on local printer and QZ Tray/driver setup.
  Previewing a label or receipt does not prove that the physical print will
  match every printer's margins or darkness.

## Related workflow guides

- [Purchase Bill Calculation](./PURCHASE-BILL-CALCULATION.md)
- [POS Keyboard Shortcuts](./POS-KEYBOARD-SHORTCUTS.md)
- [POS Shift Management](./POS-SHIFT-MANAGEMENT.md)
- [Quick Sale Workflow](./QUICK-SALE-WORKFLOW.md)
- [Barcode Label Printing Flow](./BARCODE-LABEL-PRINTING-FLOW.md)
- [Warehouse and Inventory Workflow](./WAREHOUSE-INVENTORY-WORKFLOW.md) —
  backend/warehouse implementation reference; the caveat in this guide
  describes the currently mounted frontend route.
