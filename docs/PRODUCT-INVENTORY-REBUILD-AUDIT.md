# Product-Based Inventory Rebuild: Audit and Implementation Status

**Audit date:** 2026-12-03
**Scope:** Baseline audit of the BillFlow frontend, backend, and configured
development database, plus the approved product-and-batch implementation
status. The user reports that the inventory migrations have since been applied;
this agent has not independently checked the target database.

## Execution boundary

The user approved implementation and testing on an isolated development
database copy. This does not authorize applying migrations to the configured
database, resetting inventory, or making production changes. The configured
database contains unreconciled legacy stock and inconsistent migration
history; no migration has been run by this agent. Do not infer the reported
migration state applies to the isolated development copy or production.

## Executive summary

BillFlow already has product records, purchase-created batches, batch prices,
batch-linked purchase and sales lines, and return records. It does not yet have
the requested raw-material-to-finished-SKU packing workflow. The current stock
model has multiple writable quantity stores: `products.stockQuantity`,
`product_batches.availableQuantity` (and its duplicate `quantity` field), and
the optional `warehouse_stock_balances` table. Product aggregates are not
always equal to batch totals.

The inventory route now opens a product-and-batch management UI. Warehouse-
scoped schema and APIs remain in the worktree, but warehouse stock is disabled
in these workflows. The prior read-only audit observed 2,420 pending legacy
reconciliation cases and no warehouse balance rows in the configured
development database. The current database state has not been rechecked. Do
not treat unverified legacy quantities as opening stock.

The approved direction is to retain product and batch identities needed by
historical invoices, make batch availability the only on-hand balance, derive
product totals from batches, and record every change in a new append-only
product-based movement ledger. Raw/finished relationships and packing history
are company-scoped. Retire warehouse behavior only after every caller has been
migrated and historical dependencies have been verified.

## Implementation status

Implemented in the worktree:

- Additive schema migration for batch verification, company product settings,
  pack configuration, packing orders/outputs, a product movement ledger, and
  an archive of legacy stock movements.
- Transactional packing from a verified raw-material batch into independent
  finished-product batches, with idempotency keys and reversal protection.
- Product inventory UI follows the supplied reference layout: five summary
  cards, compact product table, searchable type/category/brand/status filters,
  product details with verified batch and packing metrics, and the compact
  multi-output packing form. Product Setup and Packing History are direct
  actions; the Add Product shortcut and More menu are removed. Product Setup
  uses a packing-relationship form and an existing-configurations table.
  Product type is editable only while editing a relationship; direct-sale and
  active-configuration settings are managed in the form. Pack links can be
  edited in place or removed by deactivating the relationship; this does not
  delete products or stock. Pack quantities can be entered in grams or
  kilograms and are stored in kilograms. Create Packing includes a Back to
  Inventory action. The UI omits unsupported product stock adjustment and
  ledger actions. Merchandise
  quantity uses the product stock total, while its active-batch count includes
  positive, non-archived batches; raw and finished goods use verified batch
  quantities.
  Inventory dropdowns are searchable. The shared purchase/sales document form
  no longer requires a warehouse.
- Sales allocation and promotion previews now accept verified,
  company-scoped batches only; unbatched aggregate stock is not a saleable
  fallback. The sales batch selector no longer offers a product-stock
  fallback. Sales also reject inactive, raw-material, and explicitly
  non-saleable company products.
- Product edits and bulk edits can no longer write aggregate stock directly.
  Opening stock during product creation is still received as a verified batch;
  subsequent stock changes must use batch management.

Not complete:

- Purchase receipts, edits, deletions, and saleable supplier returns with
  cancellation reversals now write batch-linked inventory movements when
  warehouse stock is disabled. The aggregate projection and optional
  warehouse paths remain. Sales returns, Quick Sale, credit/debit documents,
  reports, and other legacy writers still contain direct aggregate stock or
  warehouse paths; they must be migrated and tested before the batch-only model
  is a complete backend cutover.
- The user reports applying the inventory migrations, but the target and
  resulting schema were not independently verified. Do not use the configured
  or production database for that verification.
- The frontend production build passed with existing dependency/source-map and
  lint warnings. Model associations were checked with a mocked Sequelize
  instance, without connecting to a database. All 284 backend tests passed with
  the database endpoint deliberately unavailable; no migration was run.

## Baseline architecture audit (before implementation)

### Frontend

- `src/features/inventory/InventoryHub.js`, `WarehouseStockPanel.js`,
  `StockAdjustmentPanel.js`, and `ProductionManagement.js` expose warehouses,
  transfers, warehouse balances, reconciliation, adjustments, and
  warehouse-backed production.
- `src/components/shared/DocumentForm.js` loads warehouses, requires a selected
  warehouse for purchase and sales invoices, and sends `warehouseId`.
- `src/features/products/Products.js` maintains an editable `stockQuantity`
  field and product-level sales/purchase analytics. It has no raw-material
  parent or packed-product inventory view.
- `src/features/products/ProductTable.js` opens
  `src/components/shared/ProductBatchTable.js`. That component manages batch
  dates, quantities, and prices, but does not show production provenance.
- POS loads batch records and sends batch allocations. Batch selection and
  price-group logic are used by POS, sales, promotions, invoice serialization,
  and returns; those contracts must remain compatible until all callers are
  switched.
- `src/api/inventory.js` and `src/store/inventoryStore.js` are warehouse-based.
  Their inventory APIs cannot simply be removed while the current UI or
  document form still calls them.

### Backend stock sources and write paths

| Workflow | Current behavior and dependency |
| --- | --- |
| Product creation/opening stock | `mysql-controllers/productController.js` writes `products.stockQuantity`, creates a `product_batches` row, and writes a `stock_movements` event. |
| Purchase receipt | `mysql-controllers/purchaseController.js` creates a batch per purchase line and links it from `purchase_items.productBatchId`. It also increments the product aggregate and writes a movement, or routes through warehouse balances when enabled. |
| Manual batch receipt | `productController.addProductBatch` creates a batch, increments aggregate product stock (or warehouse stock), and records a movement. It is not necessarily tied to a purchase invoice. |
| Product stock edit/bulk edit | `productController.updateProduct` and `updateStockBulk` can directly change `products.stockQuantity`, creating unbatched stock and maintaining an average cost. |
| Sales/POS | `mysql-controllers/salesController.js` uses `utils/inventoryBatches.js` for batch allocation, decreases product aggregate stock when warehouse inventory is disabled, and records batch-linked sales items and movements. Warehouse mode instead uses `utils/warehouseInventory.js`. |
| Sales returns | `salesController.createSalesReturn` restores a good return to its original batch when available; damaged/expired stock is tracked separately. Legacy unbatched sale items can still restore to aggregate stock. |
| Purchase returns | `mysql-controllers/purchaseReturnController.js` validates returnable purchase-line/batch quantities and return conditions, then updates batch/product or warehouse stock and records movements. |
| Quick Sale | `quickSalesController.js`, `utils/quickSaleLinking.js`, and `utils/quickSaleOpeningStock.js` support unregistered aliases, later linking to registered products/batches, and physical-count opening stock. These must not double-deduct linked sales. |
| Credit/debit documents | `mysql-controllers/documentController.js` changes `products.stockQuantity` directly for credit/debit notes without batch allocation or a stock movement. This is a separate stock-changing path to redesign. |
| Transfers/adjustments | `inventoryController.js` and `warehouseInventoryController.js` mutate warehouse/product/batch balances. Existing transfer and adjustment tables currently have no rows. |
| Production | `productionController.js` uses warehouse balances and transactions. An order has one output `productId`; completion accepts multiple batches of that same output product, not multiple finished SKUs. Output records do not directly identify their source batch. |
| Reporting/valuation | Dashboard valuation combines product aggregate and batch totals; expiry/stock reports query `product_batches`; other reports join historical movements, batch, purchase and return rows. |
| Variants/promotions | Product variants have their own stock quantity but are explicitly not integrated with warehouse inventory. Promotions and sales reference batch IDs/prices. |

### Current quantity rules and inconsistencies

- `utils/inventoryStock.js` computes unbatched stock as
  `max(product.stockQuantity - sum(batch.availableQuantity), 0)` and available
  stock as the greater of aggregate or batch totals. This tolerates divergent
  balances rather than enforcing one source.
- `product_batches` stores both `quantity` and `availableQuantity`; a model
  hook copies one to the other. The database currently has both columns.
- In the inspected development database, 3 products have batch totals greater
  than their aggregate stock; none have aggregate stock greater than batches.
  There are no negative product or batch balances in the aggregate check.
- Of 2,636 batch rows, 2,621 are linked from purchase items, 1,702 have a stock
  movement, and none link to a production output. The 15 batches not linked
  from purchase items need origin review; their origin must not be guessed.
- Regular sales write negative `SALE` movement quantities. Quick Sale linking
  and linked-sale stock deduction paths write positive quantities for a `SALE`
  movement while decreasing stock. The ledger currently has inconsistent sign
  semantics.
- All 4,803 legacy `stock_movements` rows have `companyId IS NULL`; 57 also
  have `batchId IS NULL`. One historical sales item has no batch link, while
  purchase items and sales-return items are batch-linked. These events cannot
  safely be treated as fully attributed opening stock.
- All 2,420 legacy reconciliation cases have `companyId IS NULL`. Do not infer
  company ownership or create opening stock from those cases without a
  documented mapping and physical count.
- The batch-allocation helper locks batches during sales, but stock changes are
  spread across controllers and there is no single enforced service boundary.
  New purchase, packing, sales, and return writes must use one transactional
  service with a consistent lock order and idempotency key.

## Read-only development database findings

The following are schema metadata and row counts only. No invoice, customer,
supplier, credential, or stock-detail rows were read. Counts are for the
configured development database and may change after this audit.

### Relevant current table fields

| Table | Observed relevant columns |
| --- | --- |
| `products` | `id`, `name`, `sku`, `barcode`, `MRP DECIMAL(10,2)`, `salesPrice DECIMAL(10,2)`, `purchasePrice DECIMAL(10,2)`, `stockQuantity DECIMAL(15,3)`, `unitType`, `baseUnit`, `allowDecimalQuantity`, `unbatchedAverageCost DECIMAL(12,4)`. No raw/finished type or parent relationship. |
| `product_batches` | `id`, `productId`, nullable `companyId`, `batchNumber`, `mfgDate`, `expiryDate`, `quantity DECIMAL(15,3)`, `availableQuantity DECIMAL(15,3)`, `totalReceivedQuantity`, `freeQuantity`, `damagedQuantity`, `expiredQuantity`, `mrp DECIMAL(12,2)`, `salePrice DECIMAL(12,2)`, `purchasePrice DECIMAL(12,4)`, `inventoryUnitCost DECIMAL(12,4)`, `gstPercentage`. No source raw batch or packing reference. |
| `purchase_items` | `purchaseId`, `productId`, paid/free/total quantity, tax/price snapshots, nullable `productBatchId`; `purchaseId` joins to `purchases.invoiceNumber`. |
| `sales_items` | `saleId`, `productId`, quantity and tax/price snapshots, nullable `productBatchId`, `purchaseCost`, promotion references. |
| `sales_returns` | `saleItemId`, `productId`, nullable `productBatchId`, quantity, return condition, idempotency key. |
| `purchase_return_items` | `purchaseItemId`, `purchaseId`, `productId`, non-null `productBatchId`, quantity, return condition and financial snapshots. |
| `stock_movements` | `warehouseId NOT NULL`, `productId`, nullable `batchId`, signed `quantity DECIMAL(15,3)`, movement type, reference type/ID, actor, company. It has no idempotency key. |
| `stock_adjustments` | `warehouseId`, `productBatchId`, `productId`, adjustment type, `quantity DECIMAL(10,2)`, reason, company. |
| `company_product_inventory` | `companyId`, `productId`, `inventoryType`, `allowDirectSale`; **no `stockQuantity` column** in the database. |
| `company_inventory_settings` | `companyId`, `warehouseStockEnabled`, reconciliation metadata. |
| `inventory_reconciliation_cases/items` | Product and legacy aggregate/batch snapshot quantities; cases are pending/resolved/ignored. The existing items identify old product batches. |
| `production_orders/inputs/outputs` | Company and warehouse-based orders; inputs and outputs reference products and optional batches. |
| `purchases`, `sales` | Both have `warehouseId NOT NULL`; the inspected database has no physical warehouse FK on these invoice columns. |
| `quick_sale_aliases` | Has linked product and batch columns; model expects `linkedWarehouseId`, which is absent from the database schema. |

The live database has warehouse foreign keys on `production_orders`,
`stock_adjustments`, `stock_movements`, `stock_transfers`, and
`warehouse_stock_balances`. Historical invoice warehouse fields also appear in
the frontend/backend contracts and must be treated as legacy data until their
rendering and API dependencies are removed.

### Development row counts

| Table/data | Rows |
| --- | ---: |
| Products / product batches | 2,509 / 2,636 |
| Purchase invoices / purchase items | 84 / 2,621 |
| Sales invoices / sales items | 914 / 3,570 |
| Sales returns / purchase returns | 9 / 0 |
| Quick Sale aliases / Quick Sale sale lines / Quick Sale returns | 1,127 / 2,520 / 1 |
| Stock movements | 4,803 |
| Pending reconciliation cases / items | 2,420 / 2,581 |
| Warehouses / warehouse balance rows | 2 / 0 |
| Company inventory settings / company product inventory rows | 0 / 0 |
| Stock adjustments / transfers / transfer items | 0 / 0 / 0 |
| Production recipes / orders / order inputs / order outputs | 0 / 0 / 0 / 0 |

The current 4,803 movement rows are 3,662 `SALE`, 1,039 `PURCHASE`, and 102
`RETURN` rows. These are historical ledger entries, not a safe instruction to
replay invoices into new balances.

### Schema and migration drift

- Read-only `sequelize-cli db:migrate:status` reports the two warehouse
  foundation migrations as applied, but reports the original product-batch
  and stock-adjustment migrations as pending although their tables exist.
- The database `company_product_inventory` table lacks the model/migration
  `stockQuantity` field even though warehouse-enabled controller paths write
  it.
- The database `stock_movements.movementType` enum lacks
  `PRODUCTION_CONSUME` and `PRODUCTION_OUTPUT`, although the model and
  warehouse-foundation migration code include them.
- `stock_adjustments.quantity` is `DECIMAL(10,2)` while the Sequelize model
  expects `DECIMAL(15,3)`.
- `quick_sale_aliases.linkedWarehouseId` is declared in the model but absent
  from the database.
- Product tax-rate storage also differs between model and database types.

Therefore migration status alone is not proof of actual schema. Do not run the
full migration chain or edit executed migrations as part of this rebuild.
Reconcile migration metadata against the actual schema before generating any
new migration.

## Proposed product-based architecture

### Balance authority

1. `product_batches.availableQuantity` is the only stored saleable on-hand
   balance, scoped by product, company, and batch.
2. Product on-hand quantity is computed as the sum of its eligible batch
   quantities. `products.stockQuantity` becomes a compatibility read projection
   during rollout, is never independently written, and is removed only after
   all consumers have moved to the computed value.
3. Batch metadata (`totalReceivedQuantity`, prices, dates) is not another
   current balance. Deprecate the duplicate `product_batches.quantity` field
   after callers are migrated.
4. `inventory_movements` is append-only audit history, not a second balance
   store. Batch quantity and its corresponding movement are changed in the
   same transaction. Returns/cancellations use compensating movements.
5. All new saleable stock is batch-backed. Existing unbatched or otherwise
   unverified legacy stock remains pending and is excluded from new sales until
   a physical count is approved.

### Proposed schema (not applied)

Reuse `products`, `product_batches`, purchase/sales/return records, and their
IDs where possible. Do not duplicate invoice or product master tables.

#### Existing `company_product_inventory` as company product configuration

Keep its existing company/product key and metadata, not a stock balance:

```text
id                  INT PK
companyId           INT NOT NULL FK companies.id
productId           INT NOT NULL FK products.id
inventoryType       ENUM('MERCHANDISE','RAW_MATERIAL','FINISHED_GOOD') NOT NULL
allowDirectSale     BOOLEAN NOT NULL DEFAULT TRUE
isActive            BOOLEAN NOT NULL DEFAULT TRUE
createdAt           DATETIME NOT NULL
updatedAt           DATETIME NOT NULL
UNIQUE(companyId, productId)
```

Align the Sequelize model with the observed schema by removing its
`stockQuantity` expectation. Validate raw/finished product usage on the server.

#### `product_pack_configurations`

One company-specific configuration per finished product/SKU. Store pack
consumption in the raw product's base unit; for example, 100 g is `0.100000`
when the raw product's base unit is KG.

```text
id                          BIGINT PK
companyId                   INT NOT NULL FK companies.id
rawMaterialProductId        INT NOT NULL FK products.id
finishedProductId           INT NOT NULL FK products.id
rawQuantityPerPack          DECIMAL(15,6) NOT NULL CHECK > 0
isActive                    BOOLEAN NOT NULL DEFAULT TRUE
createdAt                   DATETIME NOT NULL
updatedAt                   DATETIME NOT NULL
UNIQUE(companyId, finishedProductId)
INDEX(companyId, rawMaterialProductId, isActive)
```

The finished product remains an independent row in `products` with its own
SKU, barcode, GST, MRP, sale price, status, and batch stock.

#### Reused `product_batches`

Keep existing batch IDs because purchase items, sales items, returns,
promotions, reconciliation items, and historical reports reference them.
Keep the existing product/company/batch/date/price/cost fields. For new
records, require an authenticated `companyId`; legacy nullable company IDs
must be resolved rather than guessed.

```text
reconciliationStatus  ENUM('PENDING','VERIFIED','ARCHIVED') NOT NULL
                      DEFAULT 'PENDING' for legacy backfill
totalReceivedQuantity DECIMAL(15,6) NOT NULL
availableQuantity    DECIMAL(15,6) NOT NULL
damagedQuantity      DECIMAL(15,6) NOT NULL DEFAULT 0
expiredQuantity      DECIMAL(15,6) NOT NULL DEFAULT 0
mrp                  DECIMAL(12,2) NULL
salePrice            DECIMAL(12,2) NULL
purchasePrice        DECIMAL(12,4) NULL
inventoryUnitCost    DECIMAL(12,4) NULL
```

New purchase batches trace to `purchase_items.productBatchId`, then
`purchase_items.purchaseId` and the purchase invoice. New packed batches trace
through `packing_order_outputs.productBatchId` to the packing order's source
batch. The original source batch is not inferred from product names or prices.
Keep `quantity` read-compatible during rollout; drop/deprecate it only after
all call sites use `availableQuantity`.

#### `packing_orders`

One operation consumes one selected source batch and can output several
finished SKUs. This matches the requested user workflow and avoids ambiguous
many-source/many-output allocation in the first version.

```text
id                      BIGINT PK
companyId               INT NOT NULL FK companies.id
packingNumber           VARCHAR(60) NOT NULL
sourceProductBatchId    INT NOT NULL FK product_batches.id
status                  ENUM('DRAFT','COMPLETED','CANCELLED') NOT NULL
productionDate          DATETIME NOT NULL
wastageQuantity         DECIMAL(15,6) NOT NULL DEFAULT 0
notes                   TEXT NULL
createdBy               INT NULL FK users.id
completedAt             DATETIME NULL
reversedAt              DATETIME NULL
createdAt               DATETIME NOT NULL
updatedAt               DATETIME NOT NULL
UNIQUE(companyId, packingNumber)
INDEX(companyId, status, productionDate)
```

#### `packing_order_outputs`

One row and one distinct finished batch for each SKU in the packing run.
Prices, GST, manufacturing date, and expiry date are stored on that finished
batch, not copied into a competing price source.

```text
id                  BIGINT PK
packingOrderId      BIGINT NOT NULL FK packing_orders.id ON DELETE RESTRICT
productId           INT NOT NULL FK products.id
productBatchId      INT NOT NULL UNIQUE FK product_batches.id
quantity            DECIMAL(15,6) NOT NULL
quantityUnit        ENUM('PCS','KG') NOT NULL
createdAt           DATETIME NOT NULL
updatedAt           DATETIME NOT NULL
INDEX(packingOrderId, productId)
```

The server validates each output product has an active pack configuration for
the same raw material. Consumption is the sum of configured pack quantity
times output quantity plus recorded wastage. Lock the source batch, reject
consumption above `availableQuantity`, and atomically write consumption,
output batches, order rows, and movements.

#### `inventory_movements`

Replace active warehouse-oriented movement writes with a product/batch ledger.
Keep the legacy table intact until its full history is archived and parity
verified; do not import ambiguous events as authoritative stock movements.

```text
id                  BIGINT PK
companyId           INT NOT NULL FK companies.id
productId           INT NOT NULL FK products.id
productBatchId      INT NOT NULL FK product_batches.id
movementType        ENUM('PURCHASE_RECEIPT','PACKING_CONSUMPTION',
                         'PACKING_OUTPUT','SALE','PURCHASE_RETURN',
                         'SALES_RETURN','ADJUSTMENT','OPENING_BALANCE',
                         'REVERSAL') NOT NULL
quantityDelta       DECIMAL(15,6) NOT NULL
quantityUnit        ENUM('PCS','KG') NOT NULL
referenceType       VARCHAR(40) NOT NULL
referenceId         VARCHAR(80) NOT NULL
referenceLineId     BIGINT NULL
idempotencyKey      VARCHAR(120) NOT NULL UNIQUE
reversalOfMovementId BIGINT NULL FK inventory_movements.id
reason              TEXT NULL
performedBy         INT NULL FK users.id
createdAt           DATETIME NOT NULL
INDEX(companyId, productId, createdAt, id)
INDEX(productBatchId, createdAt, id)
INDEX(referenceType, referenceId)
```

Use signed deltas consistently: receipts/outputs/returns are positive;
consumption/sales/returns-to-supplier are negative. Map historical movement
types explicitly and preserve legacy reference IDs; never replay these rows to
derive opening stock.

#### Reconciliation

Retain `inventory_reconciliation_cases` and
`inventory_reconciliation_items` as the immutable legacy snapshot (they contain
2,420 cases and 2,581 items and have no warehouse columns). Add nullable
`physicalCountQuantity DECIMAL(15,6)` to both levels for approved physical
counts. New verified opening batches and `OPENING_BALANCE`/adjustment movements
are created only after a recorded count and approval. Keep the existing
`status`, `resolutionNotes`, `resolvedBy`, and `resolvedAt` audit fields.

### Relationships

```text
company_product_inventory.companyId  -> companies.id
company_product_inventory.productId  -> products.id
product_pack_configurations.companyId -> companies.id
product_pack_configurations.rawMaterialProductId -> products.id
product_pack_configurations.finishedProductId -> products.id
product_batches.productId -> products.id
packing_orders.sourceProductBatchId -> product_batches.id
packing_order_outputs.packingOrderId -> packing_orders.id
packing_order_outputs.productId -> products.id
packing_order_outputs.productBatchId -> product_batches.id (unique)
inventory_movements.companyId -> companies.id
inventory_movements.productId -> products.id
inventory_movements.productBatchId -> product_batches.id
```

There are no warehouse tables, warehouse IDs, or warehouse foreign keys in
these active inventory tables.

## Preserve, replace, and retire plan

### Preserve

- Product master rows/IDs, identifiers, unit configuration, and pricing fields.
- Purchase/sales invoices and line items; supplier/customer/payment records.
- Sales returns, purchase returns, Quick Sale invoices, alias and return history.
- Product batch IDs referenced by historic invoice lines, return lines,
  promotions, and audit records.
- Current `inventory_reconciliation_cases/items` as the legacy snapshot.
- All 4,803 historical stock movement rows as a read-only legacy archive.
  Import an event into the new ledger only after its company, batch, movement
  type, and signed quantity are verified; preserve its original event ID.

### Replace after cutover

- `products.stockQuantity` as a writable balance; first make it a computed API
  projection, then remove the persisted duplicate after all readers/writers are
  migrated.
- `product_batches.quantity` as a duplicate of `availableQuantity`.
- Warehouse-based inventory endpoints, stock selection, transfers, and
  warehouse-scoped adjustments.
- Warehouse-backed `production_*` behavior with `packing_orders` and
  `packing_order_outputs`.
- Direct stock updates from product editing, credit/debit notes, Quick Sale,
  returns, purchase, POS, and reports with a single transactional stock service.

### Retire only after dependency checks and explicit approval

- `warehouses` (2 rows), `warehouse_stock_balances` (0), `stock_transfers` and
  items (0), `stock_adjustments` (0), `company_inventory_settings` (0), and
  the current balance-writing behavior for `company_product_inventory`.
  Reuse that table as metadata-only company/product configuration; do not
  retain or reintroduce a stock balance there.
- Existing `stock_movements` only after all 4,803 rows are present in a
  read-only archive and row-level parity is verified. Remove its active
  warehouse association only after archive validation.
- Existing warehouse-based `production_orders/inputs/outputs` and recipes
  (currently 0 rows).
- `warehouseId` handling in `purchases` and `sales`. Keep historical values
  untouched during initial rollout; stop requiring or writing them in the new
  workflow. Drop those legacy columns only after invoice rendering/API
  dependencies are verified and the user approves that final cleanup.

The absence of current rows in some tables does not authorize dropping them;
associations and deployed application versions still need to be removed first.

## Controlled reset and migration plan

1. **Freeze and inventory the baseline.** Take a consistent full database
   backup; record schema, `SequelizeMeta`, row counts, foreign keys, index
   definitions, and hashes/checksums. Verify a restore to an isolated database.
2. **Do not edit applied migration files.** Reconcile each applied migration
   against actual `INFORMATION_SCHEMA`, especially the missing
   `company_product_inventory.stockQuantity`, the movement enum, and
   `quick_sale_aliases.linkedWarehouseId`. Resolve migration-history drift
   before adding new timestamped migrations.
3. **Implement and test the new product-based code behind no destructive
   behavior.** Update purchase, POS/sales, returns, Quick Sale, documents,
   product details, reports, and packing. No dual-writing to competing stock
   stores.
4. **Create additive schema migrations.** Add product configuration, pack
   configuration, packing tables, movement ledger, and reconciliation count
   fields. Keep old tables and columns. Add and verify FKs/indexes in the
   development database copy.
5. **Archive history, not balances.** Preserve every old movement row and its
   original ID, reference, timestamp, and raw quantity in a read-only archive.
   Because all source movements lack company attribution, 57 lack a batch, and
   historical signs are inconsistent, do not copy any event into the new
   authoritative ledger until its attribution and sign are verified. Do not
   replay historical invoices. Preserve existing product/batch IDs for invoice
   and return FKs.
6. **Physical count gate.** Mark unverified legacy batches pending. Do not
   expose them as saleable in new code. Record product/batch physical counts;
   require authorized approval before setting a batch `VERIFIED` and writing
   its opening/reconciliation movement. No quantities are fabricated.
7. **Cut over on a restored database copy.** Exercise purchase receipt, several
   packed SKUs, wastage, sales by finished batch, purchase/sales returns,
   Quick Sale linking, cancellation/reversal, concurrent packing, reports, and
   historical invoice access. Verify stock is never negative and movement
   totals reconcile to batch balances.
8. **Deploy with a maintenance/write pause.** Stop inventory writes, capture a
   final snapshot, apply only reviewed migrations, switch all consumers to the
   new service, then resume writes. Do not leave legacy code able to update
   `products.stockQuantity` or warehouse tables.
9. **Retire legacy schema later.** After a monitored period and exact
   row/reference parity checks, remove warehouse associations and deprecated
   balance fields in separately reviewed migrations. Destructive cleanup is
   never part of startup.

### Backup and rollback

- Keep a verified pre-cutover backup and a schema/data export of every table
  listed under Preserve.
- Test both migration and restoration against a database copy before production.
- Keep initial migrations additive and retain old tables until the new ledger,
  invoice APIs, reports, and POS pass parity checks.
- If validation fails before writes resume, return to the pre-cutover
  application/database snapshot. After new writes resume, pause writes and use
  only a tested, reviewed rollback that preserves those writes; never restore
  an old snapshot in a way that discards later invoices. Do not attempt to
  reconstruct old stock by replaying purchase/sales invoices.
- Do not automatically delete, truncate, reset, or recalculate inventory on
  application startup.

## Acceptance tests for implementation

In addition to the user's requested flow, cover:

- Purchase 50 KG into a new source batch; confirm purchase invoice/item links.
- Pack 20 × 500 g, 40 × 250 g, and 50 × 100 g; verify 25 KG consumption and
  25 KG remaining, with wastage tested separately.
- Verify each output is a distinct product batch with independent MRP/sale
  price and the same source batch/packing reference.
- Reject excess packing and concurrent over-consumption with full rollback.
- Sell from a selected finished batch; confirm only that batch decreases and
  raw stock is not deducted again.
- Verify purchase return, good/damaged/expired sales returns, and reversal
  movements against the original batch.
- Link a Quick Sale item and prove historical quantities are not deducted
  twice.
- Confirm every new stock mutation writes exactly one idempotent movement and
  no operation can produce negative batch availability.
- Confirm old purchase/sales invoices, payment details, return history,
  Quick Sale history, barcode printing, GST pricing, and reports remain usable.
- Confirm no active UI, route, model association, query, or stock write depends
  on a warehouse.

## Approval recorded

The user approved implementation and testing on an isolated development
database copy. This does not authorize applying migrations to the configured
database, resetting production inventory, or destructive production changes;
those actions require separate explicit approval.
