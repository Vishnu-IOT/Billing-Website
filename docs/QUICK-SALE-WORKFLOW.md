# Quick Sale workflow

## What Quick Sale is

Quick Sale is a B2C POS line-item workflow for an item that is not currently a
registered catalog product. The cashier can record the name, optional barcode,
MRP, selling price, and quantity without creating a catalog product or stock.

Quick Sale lines intentionally do not use a regular `productId`, `SalesItem`, or
`ProductBatch`. They are stored in their own table and connected to a
company-scoped Quick Sale alias. This keeps them separate from normal stock and
batch accounting.

## Cashier workflow

1. In B2C POS, scan a barcode or search/type a name.
2. The POS checks the code with `GET /api/quick-sales/resolve`.
   - A matching catalog product or variant is returned as `REGISTERED` and must
     be added through the normal product flow.
   - A linked alias returns its registered product.
   - A blocked alias cannot be used until its product mapping is reviewed.
   - An unregistered code opens the Quick Sale entry form.
3. Enter the required name, MRP, selling price, and quantity. Barcode is
   optional. Selling price must not exceed MRP.
4. The POS adds a Quick Sale line to the same cart as regular products.
5. On checkout, the request sends regular lines in `items` and Quick Sale lines
   in `quickSaleItems` to `POST /api/sales/add-sales`.

The modal and cashier flow are implemented in
[`QuickSaleModal.js`](../src/components/pos/QuickSaleModal.js) and
[`POSScreen.js`](../src/features/sales/POSScreen.js).
[`appStore.js`](../src/store/appStore.js) loads the product catalog for POS
users and for users with the Quick Sale mapping permission; aliases themselves
are fetched from the Quick Sale API.

## Validation and alias identity

Backend validation in [`quickSale.js`](../../../NodeJS/billing-backend/utils/quickSale.js)
normalizes and checks each line:

- Name: trimmed, whitespace-normalized, required, at most 255 characters.
- Barcode: optional, trimmed, at most 255 characters.
- MRP and selling price: positive amounts with at most two decimal places.
- Quantity: positive, with at most three decimal places.
- Selling price: cannot be greater than MRP.

An alias identity key is company-scoped:

- A barcode is trimmed and uppercased, producing `barcode:<value>`.
- Without a barcode, the name is Unicode NFKC-normalized, whitespace-normalized,
  trimmed, and lowercased, producing `name:<value>`.

The database has a unique `(companyId, identityKey)` constraint, so the same
alias resolves consistently within one company while companies remain isolated.
The backend checks registered product names, barcodes, SKUs, and variants before
allowing a Quick Sale line. If no alias exists, it is created when the invoice is
saved, not when the modal is merely opened.

## Cart representation and calculations

Quick Sale cart lines use `cartItemType: "QUICK_SALE"` and a stable `cartLineId`.
They carry the alias/identity information, name, barcode, MRP, entered selling
price, quantity, GST status, and calculated row totals. `productId` is null.

[`usePOSStore.js`](../src/hooks/usePOSStore.js) merges a repeated Quick Sale line
when its alias identity, price, MRP, and GST classification match; otherwise it
keeps a distinct line. Quantity edits recalculate the Quick Sale row without
calling regular product or batch stock logic.

Pricing follows the saved alias GST state:

- **GST pending:** no GST rate is assumed. The full entered selling price stays
  payable and the line is marked unclassified.
- **GST verified:** the selling price is treated as GST-inclusive (`WITH_GST`).
  Taxable value and GST are derived from the verified rate; the applicable HSN
  and tax split are saved as snapshots.
- Bill-level discounts are allocated through the normal invoice total
  calculation. The saved Quick Sale line records its line amount, allocated
  discount, net amount, taxable amount, and tax amounts where applicable.
- The Quick Sale entry form has no separate per-line discount field; any
  discount is handled by the bill-level discount calculation.

The POS shows a pending-classification notice when any Quick Sale line still
needs GST verification. Pending GST does not cause the entered amount to be
removed from the payable total.

## Saved data and relationships

| Table/model | Purpose |
| --- | --- |
| `quick_sale_aliases` / `QuickSaleAlias` | Company-scoped identity, GST verification, catalog mapping, selected inventory batch, reconciled quantity, and review status. Existing `mappedBy` and `mappedAt` fields retain the linking user and time. |
| `quick_sale_sale_items` / `QuickSaleSaleItem` | Per-invoice Quick Sale snapshots: sale, alias, cart order, name/barcode, MRP, price, quantity, line/net amounts, discounts, GST, HSN, and price type. |
| `quick_sale_audit_events` / `QuickSaleAuditEvent` | Company, alias, actor, action, reason, and before/after values for administrative changes. |
| `quick_sale_returns` / `QuickSaleReturn` | Returned quantity and credit amount for a Quick Sale invoice line. |

`Sale` has a `QuickSaleItems` association, and each saved Quick Sale line belongs
to its alias. The invoice detail response includes both regular `SalesItems`
and `QuickSaleItems`; the saved Quick Sale fields are snapshots so later alias
changes do not rewrite historical bills.

### Cart ordering

Held carts serialize the cart array, including Quick Sale lines, so its original
order is preserved. Completed invoices store regular and Quick Sale lines in
separate tables; `cartOrder` provides their shared ordering when the invoice is
loaded for editing. The POS merges and sorts both item types before restoring
the cart.

The database migration
[`20261124120000-preserve-pos-cart-order.js`](../../../NodeJS/billing-backend/migrations/20261124120000-preserve-pos-cart-order.js)
adds `cartOrder` to both item tables and adds `companyId` to held bills. The
migration backfills held-bill company IDs from the owning user when possible.

## Holding and editing bills

- **Hold:** `POST /api/pos/hold` stores the serialized cart and customer/bill
  details. Hold endpoints now require authentication and list, resume, and
  cancel records within the authenticated company.
- **Resume:** `POST /api/pos/hold/:id/resume` returns the serialized cart.
  Cart restoration explicitly recognizes Quick Sale lines without requiring a
  product ID.
- **Edit invoice:** `GET /api/sales/get-sales/:id` provides both item
  associations. The POS merges them in `cartOrder` sequence.
- **Save edit:** `PUT /api/sales/updatebyid-sales/:id` reconciles Quick Sale
  items by `quickSaleItemId`: retained lines are updated, new lines are
  validated and created, and omitted existing lines are removed. A supplied
  item ID must belong to that invoice; an existing alias mapping cannot be
  silently changed.
- **Stock:** regular items continue through the existing batch allocation and
  stock restoration/deduction logic. Quick Sale lines do not create fake
  batches or adjust registered product stock at checkout; a later explicit
  alias reconciliation can deduct historical unreturned Quick Sale quantity
  from a selected registered-product batch.

The edit request sends an explicit `quickSaleItems` array, including item IDs,
alias IDs, and cart order. If an older client omits that property, the backend
preserves the existing Quick Sale lines rather than treating them as removed.

Existing invoice edit restrictions still apply: cancelled invoices, invoices
with promotions, and invoices with returned lines are not editable through this
replacement workflow.

## Review, mapping, and GST administration

The **Quick Sale Review & History** page presents aliases by pending review,
linked product, reviewed history, or all aliases. It supports text and barcode
search, date/cashier/counter filters, sales metrics, and audit history.

Available administrative actions are permission-gated:

- `quick-sales.aliases.verify`: verify a supported GST rate and optional HSN.
  Quick Sale verification requires GST-inclusive prices and applies to future
  entries only; it does not rewrite printed or saved invoice snapshots.
  Supported rates are 0%, 0.1%, 0.25%, 1.5%, 3%, 5%, 6%, 12%, 18%, 28%, and
  40%.
- `quick-sales.aliases.map`: link an alias to an existing catalog product.
  The reviewer must also select one non-expired company batch. Linking
  transactionally deducts the alias's historical net quantity sold (all saved
  Quick Sale lines less recorded returns) from that batch, updates product
  stock, stores the selected batch and reconciled quantity on the alias, and
  records the before/after values in the audit history. Future resolution then
  uses the registered product; historical invoice lines remain unchanged
  Quick Sale snapshots.
- `quick-sales.aliases.review`: mark an alias reviewed.
- `quick-sales.aliases.unlink`: remove a mapping with a required reason. A
  batch-linked mapping restores its recorded quantity to the same batch and
  product stock in the same transaction before clearing the mapping.
- `quick-sales.aliases.view`: access the review page.

The default Staff permission set includes `quick-sales.creation.create` for
cashier entry, not the administrative alias actions. Administrators have the
full permission set. Access is enforced by the API authorization middleware and
the controllers also scope alias operations to the authenticated company.

## Quick Sale API

All Quick Sale routes are mounted under `/api/quick-sales`.

| Method and path | Purpose |
| --- | --- |
| `GET /resolve?companyId=…&barcode=…` or `?name=…` | Resolve a catalog product, existing alias, blocked mapping, or unknown item. |
| `GET /aliases` | Paginated alias list with tab, status, search, date, cashier, and counter filters. |
| `GET /aliases/:id/audit` | Read a company-scoped alias audit trail. |
| `GET /aliases/:id/batches?productId=…` | List available company-scoped batches for the selected catalog product. |
| `PATCH /aliases/:id/verify-gst` | Verify GST rate, `WITH_GST` basis, and optional HSN. |
| `PATCH /aliases/:id/mapping` | Link an alias to a catalog product and selected batch; requires `productId` and `batchId`. |
| `DELETE /aliases/:id/mapping` | Unlink an alias with a reason; reverses any recorded batch deduction. |
| `PATCH /aliases/:id/review` | Mark an alias reviewed. |
| `GET /reports` | Paginated Quick Sale line report with sales, returns, GST, cashier, counter, and alias data. |

## Returns, reports, and dashboard implications

Quick Sale returns are stored separately from regular sales returns. Returned
amounts are included in sale return-credit calculations and Quick Sale report
net sales. Since Quick Sale has no stock item or acquisition batch, returning a
Quick Sale line does not restore registered inventory.

The Quick Sale report aggregates saved invoice-line values and subtracts
recorded Quick Sale returns. Dashboard Today's Sales subtracts eligible
Quick Sale return amounts from finalized sales. Monthly profit may be reported
as incomplete when Quick Sale lines or Quick Sale returns lack historical
acquisition cost; no purchase cost is invented for untracked goods.

## Operational notes and limitations

- Apply the backend migrations before deploying code that reads `cartOrder` or
  `HoldBill.companyId`.
- Historical completed invoices created before `cartOrder` was added have no
  shared order value. Their exact original mixed regular/Quick Sale sequence
  cannot always be reconstructed; newly saved/edited invoices retain it.
- Historical held bills with an owner user can be backfilled to that user's
  company. Rows without an owner cannot be safely assigned and remain outside
  company-scoped hold queries.
- If an alias is mapped, a future scan resolves to its registered product.
  Quick Sale does not convert the old saved sales lines; the explicit alias
  reconciliation separately deducts the net historical quantity from the
  selected batch. The alias's linked batch, quantity, actor, and timestamp
  remain available for audit. Applying migration
  [`20261127120000-link-quick-sale-alias-stock-to-batches.js`](../../../NodeJS/billing-backend/migrations/20261127120000-link-quick-sale-alias-stock-to-batches.js)
  is required before deploying the new linking flow.

## Relevant implementation files

- Frontend POS entry, cart restoration, and invoice edit mapping:
  [`POSScreen.js`](../src/features/sales/POSScreen.js),
  [`QuickSaleModal.js`](../src/components/pos/QuickSaleModal.js), and
  [`usePOSStore.js`](../src/hooks/usePOSStore.js).
- Frontend invoice calculations and payload:
  [`invoice.js`](../src/utils/invoice.js).
- Alias API:
  [`quickSales.js`](../src/api/quickSales.js).
- Backend invoice persistence and retrieval:
  [`salesController.js`](../../../NodeJS/billing-backend/mysql-controllers/salesController.js).
- Backend alias resolution, review, report, and audit:
  [`quickSalesController.js`](../../../NodeJS/billing-backend/mysql-controllers/quickSalesController.js).
- Backend Quick Sale validation/pricing:
  [`quickSale.js`](../../../NodeJS/billing-backend/utils/quickSale.js).
- Models and associations:
  [`QuickSaleAlias.js`](../../../NodeJS/billing-backend/mysql-models/QuickSaleAlias.js),
  [`QuickSaleSaleItem.js`](../../../NodeJS/billing-backend/mysql-models/QuickSaleSaleItem.js),
  [`QuickSaleReturn.js`](../../../NodeJS/billing-backend/mysql-models/QuickSaleReturn.js), and
  [`modelfk.js`](../../../NodeJS/billing-backend/mysql-models/modelfk.js).
