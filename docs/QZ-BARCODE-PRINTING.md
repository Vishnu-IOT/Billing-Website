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

Barcode labels are sent through the existing QZ Tray connection and certificate-signing flow as raw EPL. Each row has four 25 × 25 mm labels across approximately 100 mm of media and is composed as an 800 × 200-dot transparent monochrome PNG. QZ Tray's EPL image support converts opaque black pixels into printer graphics between the PRN4 header and `P1` commands. Alpha quantization keeps the white background transparent and reduces the signed image payload. This avoids application-generated `GW` hex data.

The EPL media geometry is 800 dots wide, with each 200-dot label followed by a 25-dot gap and a 225-dot row pitch. The four label X anchors are 776, 576, 376, and 176. Contents fit inside each 200 × 200-dot label, with an 86 × 86-dot QR code that includes a quiet zone and encodes the product's saved barcode. Top-down Y origins are store lines 3/22, product 39, QR 57, MRP 148, and selling price 170 dots. QR pixels are read from the QR library's native canvas and resampled to exact printer-dot dimensions.

The printer driver must accept raw EPL and QZ Tray's EPL image conversion for the TVS LP 46 NEO. Driver behavior and EPL support vary, so verify with a calibration print. The preview reflects the intended label content and nominal 203-DPI geometry, but driver settings and media can still affect physical output.

Print one calibration row of four distinct products first. Measure the label and row pitch, check all four columns and content, scan each QR code, and verify feed before bulk printing. QZ accepting a job is not proof that the printer produced correct output. Existing B2C/B2B invoice and thermal print paths are unchanged.
