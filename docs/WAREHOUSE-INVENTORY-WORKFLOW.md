# Warehouse and Inventory Workflow

This guide describes the current end-to-end inventory flow across the
BillFlow frontend and backend. It documents implemented behavior, including
limitations that affect how warehouse quantities should be interpreted.

> **Current frontend navigation note:** the main `#inventory` route currently
> renders `ProductInventoryHub.js` (product setup, batch/product views, and
> packing). The separate `InventoryHub.js` component described in the
> warehouse-specific UI steps below is not mounted from the main app route.
> Warehouse, transfer, reconciliation, and warehouse-ledger behavior described
> here is backend/source capability, not a currently reachable main-menu
> workflow.

## Warehouse inventory upgrade status

The warehouse-scoped inventory foundation is behind a company-level feature
flag. The additive migration
`20261202090000-add-warehouse-inventory-foundation.js` and the follow-up
`20261202180000-normalize-warehouse-stock-balances.js` have been applied to the
development database. The follow-up normalized the warehouse balance table
name expected by the application. The foundation creates company-specific
product inventory, production recipe/order records, and pending legacy
reconciliation snapshots. Existing stock is not automatically assigned to a
warehouse.

The backend foundation includes transactional company/warehouse/batch stock
updates, a reconciliation review/approval API, stock adjustments, and a
default-off warehouse stock setting. Purchase receipts, sales, transfers,
returns, Quick Sale alias linking, and production now have warehouse-aware
paths. The API still rejects enabling warehouse stock until every
inventory-affecting transaction path is audited and verified. Do not treat the new balances as authoritative until then. The development
database has an inconsistent migration history: older migrations for existing
inventory tables are not recorded as applied. Avoid running the full migration
chain there; apply only reviewed pending migrations.

## Important inventory concepts

The system has four related but distinct inventory records:

| Record | What it represents |
| --- | --- |
| `Product.stockQuantity` | The product's aggregate on-hand quantity. It is not stored separately for each warehouse. |
| `ProductBatch.availableQuantity` | Remaining saleable quantity for a product batch, with batch prices and expiry data. A batch does not have a `warehouseId`. |
| `StockMovement` | An audit event with a `warehouseId`, product, optional batch, signed quantity, movement type, and reference. |
| `WarehouseStockBalance` | Company/warehouse/product stock keyed by batch ID or `UNBATCHED`; this is authoritative only after reconciliation and when warehouse stock is enabled. |

`ProductBatch` remains a compatibility aggregate and has no warehouse field.
When warehouse stock is disabled, balances are not initialized and a warehouse
filter in the ledger shows movements, not independent on-hand stock. After the
feature is safely enabled, query `WarehouseStockBalance` for warehouse-specific
on-hand quantities.

## Frontend workflow

### 1. Open Inventory & Warehouse Hub

1. Sign in with an account that can access inventory.
2. Open **Inventory & Warehouse Hub** from the app navigation.
3. The frontend route is protected and currently limits the page to `OWNER` and
   `STAFF` roles.
4. On opening the page, the frontend loads warehouses, the stock ledger, reorder
   alerts, and transfers into the inventory store.

The hub has five tabs:

- **Warehouses** — create, edit, and delete warehouse records.
- **Warehouse Stock** — review feature status and reconcile legacy product and
  batch stock into a selected company warehouse. Search and page through the
  reconciliation queue; review each physical count in the reconciliation
  overlay before approving it.
- **Stock Transfers** — dispatch inventory between two warehouses and mark a
  dispatched transfer as received.
- **Stock Adjustments** — add, remove, or correct stock with an auditable reason.
- **Stock Movement Ledger** — review movement history and filter by product
  and/or warehouse.

### 2. Create and manage warehouses

1. Select **Add Warehouse**.
2. Enter a name and code; address and phone are also collected by the form.
3. Optionally select **Set as Default Warehouse**.
4. Save. The frontend calls `POST /api/inventory/warehouses` and reloads the
   warehouse list.
5. To edit, use the warehouse card's **Edit** action. To delete a
   non-default warehouse, use its delete action and confirm.

If no warehouse exists, the backend creates **Main Warehouse** (`WH-MAIN`) on
the first warehouse-list request. Warehouse codes are uppercased when saved.
Selecting a default clears the previous default. The page does not currently
show an independent stock balance on each warehouse card.

### 3. Receive inventory through a purchase bill

1. Open **Purchases** and create a purchase bill in the shared document form.
2. Add products, paid quantities, any supplier free quantities, batch details,
   prices, and expiry/manufacturing information as applicable.
3. Save the bill.
4. The frontend refreshes the purchase list, invalidates the batch cache, and
   reloads products so the product catalog/POS sees current aggregate stock.

The backend creates a product batch for each purchase line. Paid and free
quantities both enter available stock; the purchase amount is calculated from
the paid quantity. The invoice form now includes a warehouse selector and saves
the selected warehouse ID with the bill. When warehouse stock is disabled,
the legacy aggregate/batch inventory behavior remains authoritative.

### 4. Review and maintain product batches

1. Open **Adjust Items & Batches** and open a product's **Batch & Expiry**
   panel.
2. The table shows batch number, prices, paid/free/received quantities,
   available quantity, manufacturing date, expiry date, and expiry status.
3. **Add Batch** collects a batch number, paid and free quantities, prices,
   and dates. Saving adds the received quantity to aggregate product stock.
4. **Edit** is intended for batch details such as pricing and dates; the
   quantity fields are read-only for an existing batch.
5. The product batch selector fetches available batches for sales and orders
   them oldest-first for the default FIFO choice. Expired batches are excluded
   from backend sales allocation.

Batch-list requests require a valid authenticated company. Batch add also
requires company details in the frontend.

### 5. Sell inventory

1. Add catalog products to a sales/POS cart and enter quantities.
2. When batches exist, the batch selector shows available quantity and batch
   pricing. A cashier may split a product across cart rows/batches where the
   UI supports it.
3. Submit the sale. The backend validates stock and batch allocation inside
   the sale transaction, saves the selected batch on each sale line, reduces
   batch availability and aggregate product stock, and records sale movements.
4. After a successful sale, the frontend invalidates the batch cache and
   refreshes products.

When the sale path permits product-level stock, the backend can allocate
unbatched stock as the positive difference between aggregate product stock and
the sum of tracked available batch quantities. POS paths requiring batch
pricing require explicit eligible batch allocation rather than silently using
unbatched stock. Quick Sale lines are separate from regular product batches;
see [Quick Sale workflow](./QUICK-SALE-WORKFLOW.md) for alias linking and
reconciliation.

### 6. Dispatch and receive a warehouse transfer

1. Open **Stock Transfers** and select **New Stock Transfer**.
2. Choose different source and destination warehouses.
3. Add one or more products with positive quantities and optional notes.
4. Submit. The frontend reports the transfer as dispatched and reloads the
   transfer list and product catalog.
5. When the goods arrive, select **Mark Received** for the `DISPATCHED`
   transfer. The frontend reloads transfers and product stock again.

The frontend displays product aggregate stock while composing a transfer. The
backend creates a transfer in `DISPATCHED` status immediately; it does not
create a draft that needs a separate dispatch action.

### 7. Check low-stock alerts and movement history

- The hub shows a reorder warning when products meet their configured reorder
  levels. **Inspect Ledger** opens the ledger tab.
- The ledger can be filtered by product and warehouse and displays timestamp,
  warehouse, product, movement type, signed quantity, and reference.
- The API returns the newest 50 movements by default. The UI's scrolling
  display paginates those already-loaded rows; it does not request additional
  server pages.

### 8. Inventory returns and direct quantity edits

- A **good-condition sales return** restores saleable batch stock (or
  product-level stock for an unbatched sale) and aggregate product stock.
- **Damaged** and **expired** sales returns are tracked in condition quantities
  on the original batch; they do not increase saleable available quantity.
- A purchase return must refer to the original purchase line and batch. A
  good-condition return reduces available and aggregate stock; damaged or
  expired returns reduce the matching condition quantity.
- Purchase returns and sales returns, plus purchase/sales bill edits and
  cancellation, are not warehouse-integrated. Those mutations are rejected
  while warehouse stock is enabled; the feature-enable API remains gated until
  the remaining stock paths are implemented.
- The product bulk-update endpoint can change `Product.stockQuantity`
  directly. It does not update `ProductBatch` quantities or create a stock
  movement, so it is not equivalent to receiving or returning a batch.

## Backend request and persistence flow

Inventory, product, purchase, and sales routes pass through the global
bearer-token authentication and API permission middleware before reaching their
controllers. The frontend additionally guards the Inventory Hub by role.

### Inventory Hub endpoints

| Action | Endpoint | Backend behavior |
| --- | --- | --- |
| List warehouses | `GET /api/inventory/warehouses` | Ensures a default warehouse exists, then returns warehouses ordered with the default first. |
| Create warehouse | `POST /api/inventory/warehouses` | Requires name and code; uppercases the code and optionally makes it the default. |
| Edit warehouse | `PUT /api/inventory/warehouses/:id` | Updates supplied fields; making it default clears the previous default. |
| Delete warehouse | `DELETE /api/inventory/warehouses/:id` | Rejects deletion of the default warehouse. |
| Read ledger | `GET /api/inventory/ledger` | Returns newest movements; supports `productId`, `warehouseId`, and `limit` query parameters. Default limit is 50. |
| Read reorder alerts | `GET /api/inventory/reorder-alerts` | Returns products whose aggregate `stockQuantity` is at or below `reorderLevel`. |
| List transfers | `GET /api/inventory/transfers` | Returns transfers with source/destination warehouses and product items. |
| Dispatch transfer | `POST /api/inventory/transfers` | Creates a `DISPATCHED` transfer, transfer items, source movements, and aggregate stock deductions in one transaction. |
| Receive transfer | `POST /api/inventory/transfers/:id/receive` | Sets received quantities, adds destination movements and aggregate product stock, then marks the transfer received. |

### Related inventory endpoints

| Workflow | Endpoint | Purpose |
| --- | --- | --- |
| Read product batches | `GET /api/products/get-Batches/:productId` | Returns product batch history; `availableOnly=true` narrows the list for selection, and `historyOnly=true` returns price history. |
| Receive a manual batch | `POST /api/products/add-Batch/:productId` | Creates a batch and increases aggregate product stock. |
| Edit batch details | `POST /api/products/update-Batch/:productId/:batchId` | Updates the selected batch record. |
| Delete a batch | `DELETE /api/products/delete-Batch/:productId/:batchId` | Deletes the selected batch record. |
| Direct stock edit | `POST /api/products/updatebulk-Products` | Updates aggregate product fields, including stock quantity; it does not write a stock movement. |
| Receive a purchase | `POST /api/purchase/add-purchase` | Saves purchase lines, creates receipt batches, and increases stock. |
| Edit/delete purchase | `PUT /api/purchase/updatebyid-purchase/:id`, `DELETE /api/purchase/delete-purchase/:id` | Legacy stock effects remain available; returns `409` while warehouse stock is enabled. |
| Save/edit sale | `POST /api/sales/add-sales`, `PUT /api/sales/updatebyid-sales/:id` | Sale creation has a warehouse-aware path; edits return `409` while warehouse stock is enabled. |
| Return goods | `POST /api/sales/return-sales/:saleId`, `POST /api/purchase-returns` | Legacy condition-aware returns remain available; returns `409` while warehouse stock is enabled. |
| Cancel purchase return | `POST /api/purchase-returns/:id/cancel` | Legacy cancellation remains available; returns `409` while warehouse stock is enabled. |

### Purchase receipt and product batches

1. `POST /api/purchase/add-purchase` saves the purchase and its lines in a
   transaction.
2. For each line, the controller normalizes the product unit and computes
   `paidQuantity + freeQuantity`.
3. `receivePurchaseBatch` creates a `ProductBatch` with batch number, dates,
   prices, company, total received quantity, and available quantity.
4. The controller increments `Product.stockQuantity` by the total received
   quantity and writes a positive `PURCHASE` movement linked to the batch and
   purchase.
5. Purchase edits reverse the previous lines and apply the edited batch and
   aggregate stock changes transactionally. Purchase returns use the original
   purchase line and batch.

Creating a product with opening stock also creates an opening batch and an
`ADJUSTMENT` movement. Adding a batch from product batch management follows a
similar receipt path and records a `PURCHASE` movement.

### Sale allocation

`POST /api/sales/add-sales` processes sale lines inside a database transaction.
The inventory allocation utility:

1. Locks candidate batches with positive available quantity.
2. Excludes batches whose expiry date is before today.
3. Uses explicit batch allocations when provided; otherwise it applies the
   applicable FIFO or permitted unbatched-stock rules.
4. Reduces each allocated batch's `availableQuantity` and synchronized
   `quantity`.
5. Saves the allocation/batch reference on sale items, records a negative
   `SALE` movement, and decrements aggregate `Product.stockQuantity`.
6. Rolls back all inventory changes if the sale fails.

The batch utility also supports restoring a batch for sale edits and returns.
POS price-group allocation has stricter company and explicit-batch checks than
the general sale path.

### Transfers

Dispatch creates the transfer record, item records, and `TRANSFER_OUT`
movements, then decrements aggregate product stock. Receiving updates each
item's received quantity to its sent quantity, adds `TRANSFER_IN` movements,
increments aggregate product stock, and changes the transfer status to
`RECEIVED`. Both operations use database transactions.

When warehouse stock is enabled, transfers allocate source quantities from
warehouse batch balances and add those exact batches to the destination on
receipt. With the feature disabled, the legacy aggregate-stock transfer path
remains in effect.

### Returns and other movement sources

`StockMovement.movementType` supports `SALE`, `PURCHASE`, `TRANSFER_IN`,
`TRANSFER_OUT`, `ADJUSTMENT`, `RETURN`, `PURCHASE_RETURN`,
`PRODUCTION_CONSUME`, and `PRODUCTION_OUTPUT`.

- Sales returns restore saleable stock only for `GOOD`; non-good conditions
  are recorded against batch condition quantities.
- Purchase returns reduce the exact original batch and write a negative
  `PURCHASE_RETURN` movement. Cancelling an eligible purchase return restores
  its stock.
- Quick Sale alias linking reconciles historical Quick Sale quantities against
  a selected registered product batch. With warehouse stock enabled, the chosen
  warehouse balance is reduced and saved with the alias; unlinking restores the
  original warehouse and batch.
- Production recipes and orders are managed from the Inventory Hub. Ingredient
  quantities are allocated manually across warehouse batches (or unbatched
  stock), and the selected lots are revalidated when the order is completed.
  Completion consumes the inputs and creates the operator-specified finished
  batch in one transaction. Finished-batch inventory cost is derived from the
  consumed ingredient lot costs. Draft and in-progress orders do not reserve
  stock; cancellation before completion has no inventory effect.

## Current limitations and operational cautions

1. **The feature remains disabled by design.** Warehouse-stock enable requests
   are rejected until all inventory mutation paths are audited and verified. The
   invoice selector is already available, but its selection does not activate
   warehouse accounting by itself.
2. **Legacy aggregate stock remains global while the feature is disabled.**
   Product batches still do not carry a warehouse ID. Do not infer per-warehouse
   on-hand amounts from legacy movement totals.
3. **Production is implemented but remains behind the feature gate.** Its
   recipe/order endpoints, manual lot allocation, and completion transaction
   require an applied schema migration and full workflow verification before
   warehouse stock can be enabled.
4. Stock adjustment creation requires warehouse stock to be enabled and
   reconciliation to be complete. Transfers use warehouse balances when
   enabled; otherwise their legacy aggregate-stock behavior remains active.
5. Product-bearing legacy documents are blocked from stock-affecting conversion
   while warehouse stock is enabled; their conversion flow does not yet write
   warehouse balances or movements.
6. The development database migration history is inconsistent. Review the
   migration history before applying any further migrations; do not replay the
   full chain against the development database.

## Source map

Frontend:

- [AppShell.js](../src/layouts/AppShell.js) — Inventory Hub route and role guard.
- [InventoryHub.js](../src/features/inventory/InventoryHub.js) — warehouse,
  transfer, reorder-alert, and ledger UI.
- [inventory.js](../src/api/inventory.js) and
  [inventoryStore.js](../src/store/inventoryStore.js) — inventory API calls
  and frontend state.
- [BatchSelector.js](../src/components/shared/BatchSelector.js) and
  [ProductBatchTable.js](../src/components/shared/ProductBatchTable.js) —
  batch selection and maintenance.
- [refreshProductsAfterInventoryChange.js](../src/store/refreshProductsAfterInventoryChange.js)
  — batch-cache invalidation and product refresh after inventory changes.
- [DocumentForm.js](../src/components/shared/DocumentForm.js) — shared purchase
  and sales bill form.

Backend repository (`D:\NodeJS\billing-backend`):

- [inventoryRoutes.js](../../../NodeJS/billing-backend/routes/inventoryRoutes.js)
  and [inventoryController.js](../../../NodeJS/billing-backend/mysql-controllers/inventoryController.js)
  — warehouse, transfer, ledger, and reorder APIs.
- [warehouseController.js](../../../NodeJS/billing-backend/mysql-controllers/warehouseController.js)
  — warehouse CRUD and default warehouse creation.
- [inventoryBatches.js](../../../NodeJS/billing-backend/utils/inventoryBatches.js)
  — purchase batch receipt, sale allocation, and batch restoration.
- [inventoryStock.js](../../../NodeJS/billing-backend/utils/inventoryStock.js)
  — aggregate versus unbatched quantity calculations.
- [purchaseController.js](../../../NodeJS/billing-backend/mysql-controllers/purchaseController.js)
  and [salesController.js](../../../NodeJS/billing-backend/mysql-controllers/salesController.js)
  — purchase and sale inventory effects.
- [purchaseReturnController.js](../../../NodeJS/billing-backend/mysql-controllers/purchaseReturnController.js)
  — purchase return stock and condition handling.
- [productionController.js](../../../NodeJS/billing-backend/mysql-controllers/productionController.js)
  — recipe and order APIs, manual ingredient lot allocation, and transactional
  input consumption/finished-batch receipt.
- [ProductionManagement.js](../src/features/inventory/ProductionManagement.js)
  — recipe setup, production orders, manual batch allocation, and completion.
- `mysql-models/Product.js`, `ProductBatch.js`, `Warehouse.js`,
  `StockMovement.js`, `StockTransfer.js`, and `StockTransferItem.js` — inventory
  persistence models.
