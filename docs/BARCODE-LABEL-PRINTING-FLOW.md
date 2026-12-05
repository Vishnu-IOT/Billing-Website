# Barcode Label Printing: End-to-End Flow

This report follows a product barcode from product setup through a physical
label print. It covers the React UI, barcode APIs, QZ Tray signing, image/EPL
generation, and the Windows printer handoff.

## At a glance

The browser prepares and prints the label. The backend creates or persists the
product barcode and, when configured, signs QZ Tray requests. It does **not**
render the label, make a print job, or send label data to a backend print queue.

```text
Product form
  -> generate a candidate barcode (optional)
  -> save product and barcode
  -> Adjust Items: select products / open Barcode
  -> ensure each product has a saved barcode
  -> preview labels and choose copies
  -> connect QZ Tray and select the Windows printer
  -> print and verify a calibration row
  -> capture label graphics into 800 x 200 PNG row images
  -> send rows as raw EPL through QZ Tray
  -> Windows printer driver -> physical label printer
```

The product label's QR code contains the saved product barcode. It is not a
printed one-dimensional barcode. The separate printer-test button sends TSPL
with a Code 128 test barcode; that test is not the product-label print path.

## 1. Product barcode creation and persistence

### Product setup UI

The product form in `src/features/products/Products.js` has a required Barcode
field. The **Generate Barcode** button calls `handleGenerateBarcode`, which
calls `generateProductBarcodeAPI` in `src/api/products.js`. The API sends:

```text
POST /api/products/barcode/generate
```

The backend returns a candidate barcode. The button fills the form field and
clears its validation error, but **does not save the product or reserve the
barcode**. The user still has to save the product. A user can also type a
barcode manually.

Before submitting a product, `validateForm` checks that the barcode is
non-empty. `buildProductPayload` trims and includes it. `handleSave` sends the
payload through the app store's product creation flow, which calls:

```text
POST /api/products/add-Products
```

### Backend candidate generation and uniqueness

The product controller uses `utils/productBarcode.js`:

1. `createProductBarcode` makes a zero-padded 14-digit candidate from
   cryptographically random bytes.
2. `findAvailableProductBarcode` checks the candidate against product barcodes
   and product-variant barcodes. It retries up to 10 times, then reports that
   it could not find a unique value.
3. `getProductBarcodeFields` validates a submitted value and checks for
   collisions before saving. A duplicate is rejected rather than silently
   assigned to another product.
4. The product table stores the printable value in `barcode` and a separate
   uniqueness key in `barcodeUniqueValue`. The response serializer removes
   `barcodeUniqueValue` from returned product data.

The backend also has a unique index on `products.barcodeUniqueValue` from
`migrations/20261126100000-add-product-barcode-uniqueness.js`. The database
constraint is the final protection against a race between generating a
candidate and saving it.

### Legacy product with no barcode

The print dialog does not invent a QR value in the browser. During preparation,
it first checks `product.barcode`. If that value is blank, it calls
`ensureProductBarcodeAPI`:

```text
PUT /api/products/barcode/:id
```

The backend's `ensureProductBarcode` handler checks for a valid authenticated
company and product. If the product already has a barcode, it returns the
existing saved product. Otherwise it locks the product row, generates a
non-conflicting value, writes `barcode` and `barcodeUniqueValue` in a
transaction, and returns the saved product. This makes later label runs use the
same value.

After newly generated print-time barcodes are persisted, the dialog calls
`onBarcodeSaved` (wired to `refreshProducts` by `ProductTable`) so the product
list can show the latest saved data. If refreshing fails, it reports a warning;
the barcode itself may already have been saved. If barcode preparation fails
for any selected product, the dialog shows the error and does not enable
printing.

### Relevant backend endpoints

| Endpoint | Purpose |
| --- | --- |
| `POST /api/products/barcode/generate` | Return an available candidate; does not persist it. |
| `PUT /api/products/barcode/:id` | Return the existing barcode or generate and persist one for that product. |
| `POST /api/products/add-Products` | Create the product and validate/store its submitted barcode. |

These endpoints are implemented in the backend product routes and controller.
The API is behind the application's global authentication/authorization
middleware; candidate generation and ensure also use the route-level
`authenticateLoyaltyUser` middleware.
Frontend requests use `BASE_URL` from `src/api/client.js`; it is overridden by
`REACT_APP_BASE_URL` when configured and otherwise defaults to
`http://localhost:5001/api`.

## 2. Opening the label station and choosing products

Barcode label actions are in `src/features/products/ProductTable.js`:

- Each product row has a **Barcode** action. It opens the dialog for that
  product with a starting quantity of 12 labels.
- Product checkboxes support **Print Selected**. The table-level action opens
  the dialog for selected products with one label per product by default.
- **Select all products on this page** affects the visible page. Selections
  are retained by product ID while paging; the selected products are resolved
  from the products currently in the app store.
- The modal passes the selected product records, default quantity, store name,
  product-refresh callback, and close callback to `BarcodeLabelPrint`.

The list supplies saved product values. Unsaved inline table edits are not
passed into the print dialog; save changes and refresh the product list before
printing if a price was just edited.

The store name passed to the dialog is selected from the first company record,
using this fallback order:

1. `display_name`
2. `legal_name`
3. `companyName`
4. `name`

The dialog blocks printing when no usable store name is available.

## 3. Preparing label data and setting copy counts

`BarcodeLabelPrint` accepts either one `product` or a `products` array. It
normalizes IDs (`id` or `_id`) and drops missing or duplicate IDs.

On mount or when its input products change, its preparation effect:

1. Clears prior prepared state and displays the loading state.
2. Uses `Promise.allSettled` to prepare each product independently.
3. Keeps a product's existing barcode unchanged, or calls the backend ensure
   endpoint for a missing one.
4. Refreshes the product store if new barcodes were saved.
5. Shows the prepared products and initializes each copy count.
6. Displays a preparation error if any product could not be prepared.

The initial copy count is taken from the dialog's `quantity` prop, defaults to
one, and is capped at 100. Each product can then be set independently from 1
through 100 copies. The generated print-label list repeats each prepared
product according to its own copy count.

Job limits:

- At most 100 distinct products per job.
- At most 2,000 total labels per job.
- At most 100 copies for any one product.
- Four label positions per row.

The dialog shows product, label, and row totals, and previews rows of four.
Unused positions on a partial final row remain blank. The preview reverses each
row for the visual layout used by the printer image.

## 4. What is printed on a product label

For each product, the preview displays:

- Store name, split across up to two balanced lines.
- Product name.
- QR code generated from the saved `barcode` string.
- MRP.
- Discounted selling price.

The final price is computed in `getDiscountedSalesPrice` from the saved selling
price and product discount:

```text
round to 2 decimals(selling price * (1 - clamped discount percentage / 100))
```

The discount percentage is clamped between 0 and 100. The MRP is visually
struck through. If a price is absent, the preview displays a dash.

The QR is rendered as a canvas using `QRCodeCanvas` with error-correction
level `L`, an included quiet-zone margin, and an 86 × 86 dot target. The text
and QR are only rendered in the browser; the backend does not create an image
or QR code.

## 5. QZ Tray connection and printer selection

The browser uses `src/services/qzBarcodePrintService.js`, which wraps
`qz-tray`.

### Connection sequence

When the user clicks **Connect QZ Tray**:

1. `connectQZ` returns immediately if QZ Tray is already connected, or shares
   an in-progress connection promise.
2. `configureSigning` requests the backend signing configuration.
3. If production signing is configured, the browser registers the public
   certificate, selects SHA-512, and registers a callback that sends each QZ
   signing string to the backend for a signature.
4. The browser opens the QZ Tray WebSocket connection with three retries.
5. `getBarcodePrinters` asks QZ Tray for printers installed on the local
   Windows computer.
6. The dialog reuses its saved printer if it is still available; otherwise it
   prefers a name matching `TVS ... LP 46 NEO`, then falls back to the first
   printer found.
7. `selectBarcodePrinter` saves the selected printer name in browser
   `localStorage` under `billflow-barcode-qz-printer`.
8. `getBarcodePrintStatus` checks that QZ Tray is connected and that the
   selected name is present in the discovered printer list.

This is printer discovery, not a physical health or paper check. A detected
printer name does not prove that the printer can feed media or print correctly.

### Backend signing support and access

The backend provides:

| Endpoint | Purpose |
| --- | --- |
| `GET /api/qz/signing-config` | Return whether signing is configured and, if so, the public certificate. |
| `POST /api/qz/sign` | Sign the QZ request string server-side and return a Base64 signature. |

`qzSigning.js` reads either inline `QZ_CERTIFICATE` / `QZ_PRIVATE_KEY` values or
`QZ_CERTIFICATE_PATH` / `QZ_PRIVATE_KEY_PATH` file paths. For each value, use
either the inline variable or its path variable, not both. Both certificate
and private key are required for signing. The private key stays on the backend
and is never returned to the browser. Relative file paths resolve from the
backend project root.

QZ endpoints are covered by the application's global JWT authentication and
authorization middleware. The QZ permission rule permits one of
`products.catalog.view`, `pos.billing.access`, or `quick-sales.aliases.map`.
`validateQzOrigin` also restricts origins: development permits localhost on
port 3000; production uses exact origins from `QZ_ALLOWED_ORIGINS` and requires
HTTPS.

If signing is not configured, the backend reports `configured: false` and the
browser connects without production signing. QZ Tray may then show a trust or
print-confirmation prompt. For production silent/trusted printing, configure a
QZ-issued certificate and matching private key on the backend host. Never put
the private key in React environment variables, the browser bundle, or source
control.

The existing setup and hardware notes are in
[QZ-BARCODE-PRINTING.md](./QZ-BARCODE-PRINTING.md).

## 6. Calibration and the separate TSPL test

The dialog has two different test/print paths:

### TSPL test label

**Print TSPL test label** sends a small raw TSPL command containing `TEST ITEM`
and a fixed Code 128 value `12345678`. It checks that QZ Tray can submit a
command to the selected printer. It does not test the real product-label
renderer, saved barcode QR, or PRN4/EPL output.

### PRN4 calibration row

**Print Calibration Row** requires at least four distinct prepared products.
It prints one copy each of the first four prepared products, regardless of
their normal copy counts. Once QZ accepts the row, the UI asks the operator to
physically verify the four-column order, label size, row pitch, and QR scans.
The operator must check the confirmation box before **Print All Labels** is
enabled.

Calibration is important because preview dimensions and QZ acceptance cannot
verify the printer's loaded media, driver configuration, feed calibration, or
actual scanner readability.

## 7. Raster-to-EPL conversion and physical print submission

The production label path is implemented by `src/utils/prn4Epl.js`.

### Geometry

`PRN4_LAYOUT` defines:

| Setting | Value |
| --- | ---: |
| Printer density | 203 DPI |
| Row image | 800 × 200 dots |
| Label | 200 × 200 dots (nominal 25 × 25 mm) |
| Labels per row | 4 |
| Vertical gap | 25 dots (about 3.1 mm) |
| Row pitch | 225 dots (about 28.2 mm) |
| QR target | 86 × 86 dots |
| Column anchors | 776, 576, 376, 176 |

The vertical origins are store line 1 at 3 dots, store line 2 at 22, product
name at 39, QR at 57, MRP at 148, and selling price at 170.

The code captures individual text elements using `html2canvas` at
`203 / 96` scale and requires the captured pixel dimensions to match their
configured printer-dot dimensions. It reads the QR from its native canvas and
resamples it to the 86 × 86 target while preserving its quiet zone.

### Bitmap composition

For each group of up to four labels:

1. `captureLabelGraphics` captures the store lines, product name, selling
   price, MRP, and QR from the hidden/visible preview DOM.
2. `captureBitmap` converts text elements to bitmaps and trims whitespace to
   printable ink. `captureQrBitmap` reads the QR canvas.
3. `composePrn4BitmapRow` places those graphics at the PRN4 coordinates and
   rejects graphics that exceed the configured print area.
4. `encodeBitmapRow` writes the row pixels to a browser canvas and encodes a
   PNG as Base64.
5. `renderPrn4EplRows` returns one `{ imageBase64, labels }` entry per row and
   caches graphics by product ID while rendering the job.

Both rendering and QZ transport cap a row image at 17,000 Base64 characters.
The QZ service rejects empty, non-PNG, oversized images, missing printer names,
disconnected requests, and label counts outside one through four. The UI also
requires the selected printer to be in QZ Tray's current discovered-printer
list before enabling print actions.

### QZ print payload

`printBarcodeLabels` creates a QZ printer configuration and submits three
pieces of data:

1. `PRN4_HEADER` (`I8,A`, `q800`, `Q200,25`, and other EPL setup commands),
   which initializes the job and sets row media geometry.
2. The Base64 PNG as QZ raw image data, with `language: EPL`, origin `(0, 0)`,
   and alpha quantization. QZ converts the monochrome image into printer
   graphics.
3. `P1` to print one row.

The browser submits rows sequentially. It increments the accepted-label count
only after QZ reports the expected row count. If a later row fails, the UI
reports how many labels had already been submitted and warns that the last
request may have reached Windows. Do not retry blindly; inspect the printer
first to avoid duplicate labels.

The success state means **submitted to QZ Tray**, not confirmed physically
printed. Confirm output at the device.

## 8. Backend versus browser responsibilities

| Responsibility | Where it happens |
| --- | --- |
| Generate candidate product barcode | Backend `utils/productBarcode.js` |
| Validate and save product barcode | Backend product controller and database |
| Persist missing legacy barcode before printing | Backend `PUT /api/products/barcode/:id` |
| Choose products, copies, store name, and preview | React product table and label dialog |
| Render QR and label text | Browser (`qrcode.react`, DOM, `html2canvas`) |
| Compose PNG row and PRN4 layout | Browser `src/utils/prn4Epl.js` |
| Discover Windows printers | Local QZ Tray service |
| Sign QZ requests | Backend `qzSigningController.js` and `utils/qzSigning.js` |
| Submit raw EPL/image data to printer | Browser -> QZ Tray -> Windows printer driver |
| Check actual printed label | Operator at the printer |

There is no backend label-PDF endpoint, print-job table, or server-side print
queue in this flow. Product creation or label printing does not itself change
stock quantities.

## 9. Troubleshooting

| Symptom | What to check |
| --- | --- |
| Barcode generation fails | Check the authenticated request, database availability, and whether collisions exhausted the candidate retries. |
| A product cannot be prepared | Check that the product ID is valid and the ensure-barcode endpoint returned a saved barcode. |
| Store name error | Check the company record's display/legal/company name fields. |
| QZ Tray will not connect | Start QZ Tray on the computer running the browser; check WebSocket access and the QZ trust prompt. |
| No printer appears | Install/enable the Windows printer and driver, then reconnect and refresh the printer list. |
| Printer is selected but output is absent | Check Windows print queue, driver raw EPL/image support, cable/network connection, media, and printer status. |
| Label is shifted, clipped, or feeds incorrectly | Print the calibration row; verify media width, gap, orientation, DPI, and driver settings. |
| QR is unreadable | Scan several calibration labels and check QR quiet zone, print darkness, speed, media, and alignment. |
| UI says submitted but nothing printed | QZ acceptance only confirms submission; it is not proof of device output. Check the Windows queue and printer. |
| Partial job failed | Check already submitted labels before retrying; the UI reports accepted count to reduce accidental duplicates. |

## 10. Function and source reference

### Frontend

| File/function | Role |
| --- | --- |
| `src/features/products/ProductTable.js`: `openBarcodePrint`, `toggleBarcodeProduct`, `togglePageBarcodeProducts` | Opens the dialog, tracks selected IDs, and selects visible-page products. |
| `src/components/shared/BarcodeLabelPrint.js`: `productIdOf`, `readSavedProduct`, `getStoreNameLines` | Normalizes IDs, validates ensure-barcode responses, and splits store name. |
| `BarcodeLabelPrint`: product-preparation effect, copy/row calculations | Reuses saved barcodes or persists missing ones; refreshes products; builds per-product copies and four-label preview rows. |
| `BarcodeLabelPrint`: `handleCopyCountChange`, `handleConnectQZ`, `handlePrinterChange` | Manages quantities, QZ discovery, printer persistence, and calibration reset. |
| `BarcodeLabelPrint`: `handlePrintTsplTest`, `handlePrint` | Sends the distinct TSPL test or the calibrated PRN4/EPL product rows. |
| `src/api/products.js`: `generateProductBarcodeAPI`, `ensureProductBarcodeAPI` | Calls barcode candidate and ensure endpoints. |
| `src/services/qzBarcodePrintService.js`: `isConnected`, `configureSigning`, `connectQZ`, `disconnectQZ`, `isQZConnected` | Configures QZ signing and manages/checks its WebSocket. |
| `qzBarcodePrintService.js`: `getBarcodePrinters`, `selectBarcodePrinter`, `getSelectedBarcodePrinter`, `getBarcodePrintStatus` | Discovers, saves, restores, and validates the printer selection. |
| `qzBarcodePrintService.js`: `printBarcodeLabels`, `printTsplTestLabel` | Submits production EPL-image rows and the separate TSPL test. |
| `qzBarcodePrintService.js`: `isValidPrn4Image` | Validates image format and signed-image size before QZ submission. |
| `src/utils/prn4Epl.js`: `hasInk`, `cropBitmapToInk`, `bitmapPosition`, `composePrn4BitmapRow`, `labelGraphics`, `renderPrn4EplRows` | Finds/crops printable pixels, calculates safe placement, composes rows, and returns encoded PNG rows. |
| `prn4Epl.js`: `captureBitmap`, `captureQrBitmap`, `captureLabelGraphics`, `drawBitmap`, `encodeBitmapRow` | Captures, positions, rotates, and encodes individual label graphics. |

### Backend

The paths in this table are relative to the companion backend repository at
`D:\NodeJS\billing-backend`.

| File/function or route | Role |
| --- | --- |
| `mysql-controllers/productController.js`: `generateProductBarcodeCandidate` | Returns a unique, unpersisted candidate. |
| `mysql-controllers/productController.js`: `createProduct` | Validates and stores a submitted barcode with the new product. |
| `mysql-controllers/productController.js`: `ensureProductBarcode` | Transactionally saves a barcode when a print request finds it missing. |
| `utils/productBarcode.js`: `normalizeProductBarcode`, `createProductBarcode`, `findAvailableProductBarcode`, `getProductBarcodeFields` | Normalizes/validates values, generates candidates, checks collisions, and creates persistence fields. |
| `mysql-controllers/qzSigningController.js`: `getSigningConfig`, `signRequest` | Returns public signing configuration and signs QZ request strings. |
| `utils/qzSigning.js`: `readPemSetting`, `getQzSigningConfig`, `signQzRequest` | Reads configured certificate/key material and signs with RSA-SHA512. |
| `middleware/qzOrigin.js`: `allowedQzOrigins`, `validateQzOrigin` | Builds the allowed-origin set and restricts QZ signing endpoints to it. |
| `middleware/authorizeApiRequest.js` | Applies the QZ permission rule. |

### Tests

- `src/components/shared/BarcodeLabelPrint.test.js` covers saved/missing
  barcodes, layout, calibration gating, copy counts, and partial submissions.
- `src/services/qzBarcodePrintService.test.js` covers QZ connect/signing,
  printer persistence, EPL row payloads, and TSPL test validation.
- `src/utils/prn4Epl.test.js` covers dimensions, cropping, row composition,
  PNG-row rendering, and order.
