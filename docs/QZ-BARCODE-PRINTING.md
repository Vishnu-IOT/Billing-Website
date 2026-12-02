# QZ Tray barcode printing

QZ Tray is used only by the barcode-label overlay. Existing B2C/B2B invoice and thermal bill print paths are unchanged.

## Windows setup

1. Install QZ Tray 2.2 or newer on the Windows computer connected to the TVS LP 46 NEO, and install the TVS Windows printer driver.
2. Keep the printer connected, start QZ Tray, then open BillFlow's Adjust Items → Barcode Labels overlay.
3. Choose **Connect QZ Tray**, select the installed barcode printer, and run a single calibration row before bulk printing.
4. If the production certificate has not been configured, QZ Tray will show its trust prompt. This is development/testing mode; do not approve a site you do not recognize.

## Hostinger production signing

Obtain a QZ Tray production certificate and matching 2048-bit PKCS#8 private key through QZ Industries. Upload both files to the backend host in a directory that is not publicly served, and set these backend-only environment variables on Hostinger:

- `QZ_CERTIFICATE_PATH`: the path to the public X.509 certificate file.
- `QZ_PRIVATE_KEY_PATH`: the path to its matching private-key PEM file. Protect this file with restrictive server-side permissions and never commit it.
- `QZ_ALLOWED_ORIGINS`: comma-separated exact HTTPS origins of the BillFlow frontend, with no paths or wildcards (for example `https://billing.example.com`).

Relative file paths resolve from the backend project root; absolute paths are also supported. The backend still accepts inline `QZ_CERTIFICATE` and `QZ_PRIVATE_KEY` values if needed, but file paths are preferred. Never place the private key in React environment variables, source control, or a frontend bundle. The authenticated `/api/qz/signing-config` endpoint returns only the public certificate, and `/api/qz/sign` signs QZ's SHA-512 request string server-side. Both require the signed-in user and product-catalog/POS permission. Restart the backend after setting the variables.

Use the QZ-issued production certificate for trusted, silent printing. Without it, QZ Tray may ask the user to trust/allow the connection and print request.

## Media and hardware validation

Barcode labels are sent through the existing QZ Tray connection and certificate-signing flow as raw EPL commands. The print job uses the PRN4 header and media commands (`I8,A`, `q812`, `O`, `JF`, `ZT`, `Q203,25`, `N`, and `P1`). It does not send the four-column preview as one PNG or JPEG.

The source PRN4 geometry is retained: 812-dot print width, 203-dot label length, 25-dot gap, 228-dot row pitch, and X anchors 788, 585, 382, and 179. The label contents are reflowed vertically to fit the 87 × 87-dot QR code; its monochrome graphic includes a quiet zone and encodes the product's saved barcode. New top-down Y origins are store lines 3/22, product 40, QR 58, MRP 150, and selling price 173 dots. The source `A` and `B` commands use rotation value `2`; generated `GW` bitmaps are therefore rotated 180 degrees before packing. QR pixels are read from the QR library's native canvas at the exact printer-dot dimensions. Text and QR graphics are packed into individual EPL `GW` commands at 203 DPI, with source-template CRLF command boundaries and MSB-first hexadecimal bitmap bytes. No PNG/JPEG bytes are passed as raw printer commands.

The printer driver must pass raw EPL commands to the TVS LP 46 NEO. Driver behavior and EPL support vary, so use the TVS driver/setting that accepts EPL and verify with a calibration print. The preview reflects the intended label content and nominal 203-DPI geometry, but driver settings and media can still affect physical output.

Print one calibration row of four distinct products first. Measure the label and row pitch, check all four columns and content, scan each QR code, and verify feed before bulk printing. QZ accepting a job is not proof that the printer produced correct output. Existing B2C/B2B invoice and thermal print paths are unchanged.
