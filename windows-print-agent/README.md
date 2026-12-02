# Legacy BillFlow Windows print agent

This agent is no longer used by the current BillFlow barcode-label workflow. Barcode labels now connect directly from the browser to QZ Tray; see [QZ Tray barcode printing](../docs/QZ-BARCODE-PRINTING.md). Do not start or configure this legacy agent for the current BillFlow UI.

This local agent accepts already-rendered BillFlow label-row PNGs and submits them through the installed Windows printer driver. It binds only to `127.0.0.1`, requires an exact configured browser origin and a bearer pairing secret, and does not accept commands or filesystem paths from requests.

## Configure and run

1. Install Node.js 18 or newer.
2. Discover the installed queue name in PowerShell:

   ```powershell
   Get-Printer | Format-Table Name, DriverName, PortName, PrinterStatus -AutoSize
   ```

3. Edit `config.json`:
   - Set `printerQueue` to the exact Windows queue `Name`.
   - The template allows the Firebase Hosting origins `https://billflow-63ff9.web.app`, `https://billflow-63ff9.firebaseapp.com`, and local development at `http://localhost:3000`. If BillFlow is served from a custom domain, add that exact origin including scheme; do not use `*`, paths, or trailing slashes.
   - Keep the configured BillFlow raster geometry at 203 DPI, 101.5 mm width, 28.5 mm row pitch, four columns, and no scaling. `offsetsMm.x` and `.y` may be adjusted from their initial zero values within ±10 mm; these are trusted local configuration values and cannot be supplied by print requests.
   - `pairingSecret` may remain empty. On first startup, the agent securely generates a 256-bit secret in the ignored local `pairing.secret` file and prints it to the console. Paste that secret into the BillFlow barcode print overlay's local-agent pairing field. Keep it private; do not commit it. Alternatively, configure a private secret of at least 32 bytes in `pairingSecret`.
4. From this directory, run `npm start`. The agent reports configuration and queue-related failures in its HTTP responses and logs request method/path/status without recording credentials or image data.
5. Run `npm test` for platform-independent validation tests.

Paste the startup pairing secret into BillFlow's print-agent overlay field. If BillFlow is hosted over HTTPS, Chrome may prompt to allow **Local network access** when it connects to the loopback agent; grant that permission for the BillFlow site. The agent answers the corresponding private-network preflight only for configured exact origins.

The configured queue is a placeholder until set. The process must run in the interactive Windows user session that has access to that printer queue.

## HTTP API

All routes require an exact `Origin` listed in `allowedOrigins`; CORS preflight is allowed only for listed origins and supported routes. `/printer/status` and `/print` require `Authorization: Bearer <pairing-secret>`. Health is unauthenticated for frontend liveness checks.

- `GET /health` — returns `{"success":true}`.
- `GET /printer/status` — returns `{"success":true,"data":{"printerName":"...","status":"...","ready":true}}`.
- `POST /print` — JSON body:

  ```json
  {
    "images": [
      { "data": "<base64 PNG>", "width": 812, "height": 228, "labels": 4 }
    ],
    "labelsQueued": 4
  }
  ```

Each image must be a structurally valid PNG at exactly 812 × 228 pixels. Row label counts must be 1–4, and `labelsQueued` must equal their sum. Requests are bounded to 24 MiB, with up to 40 rows. Successful print responses use `{"success":true,"data":{"jobId":null,"labelsQueued":4,"status":"submitted"}}`. Errors use `{"success":false,"message":"..."}`. The `PrintDocument` API does not expose a reliable Windows spool job ID, so this implementation returns `null`.

## Print behavior and limitations

The Windows-only helper uses .NET `System.Drawing.Printing.PrintDocument`, the selected installed queue, a 400 × 112 hundredths-inch custom paper size, zero margins, and one raster row per page. It sets the graphics unit to printer pixels, translates the drawing origin by the configured millimetre offsets at 203 DPI, and draws each 812 × 228 image at its native pixel dimensions; the image and paper geometry remain fixed, with no fit-to-page or scaling option. The source frontend is responsible for producing the specified 203-DPI 4-column row.

The Node tests use a mock print adapter and do not verify Windows driver behavior, media calibration, physical output, or actual spooler submission. Driver handling of custom media and device resolution varies; validate paper size, orientation, and feed calibration on the target TVS LP 46 NEO before production use. The agent submits once and does not automatically retry.
