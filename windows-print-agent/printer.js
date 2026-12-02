'use strict';

const { spawn } = require('node:child_process');

const POWERSHELL_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$inputText = [Console]::In.ReadToEnd()
$request = $inputText | ConvertFrom-Json

try {
  if ($request.operation -eq 'status') {
    $printer = Get-Printer -Name ([string]$request.printerQueue) -ErrorAction Stop
    $status = [string]$printer.PrinterStatus
    $notReady = $status -match '(?i)Offline|Paused|NotAvailable|Error'
    [Console]::Out.WriteLine((@{
      ok = $true
      queue = [string]$printer.Name
      driverName = [string]$printer.DriverName
      portName = [string]$printer.PortName
      printerStatus = $status
      ready = -not [bool]$notReady
    } | ConvertTo-Json -Compress))
    exit 0
  }

  if ($request.operation -ne 'print') {
    throw 'Unsupported internal operation.'
  }

  $printerName = [string]$request.printerQueue
  $settings = New-Object System.Drawing.Printing.PrinterSettings
  $settings.PrinterName = $printerName
  if (-not $settings.IsValid) {
    throw "Printer queue '$printerName' is not installed or is unavailable."
  }

  $images = New-Object System.Collections.Generic.List[object]
  $streams = New-Object System.Collections.Generic.List[object]
  foreach ($row in $request.images) {
    $bytes = [Convert]::FromBase64String([string]$row.data)
    $stream = New-Object System.IO.MemoryStream(,$bytes)
    $image = [System.Drawing.Image]::FromStream($stream, $true, $true)
    if ($image.Width -ne 812 -or $image.Height -ne 228) {
      $image.Dispose()
      $stream.Dispose()
      throw 'Decoded image dimensions do not match the supported label format.'
    }
    $image.SetResolution(203, 203)
    $streams.Add($stream)
    $images.Add($image)
  }

  $document = New-Object System.Drawing.Printing.PrintDocument
  $document.PrinterSettings.PrinterName = $printerName
  $document.PrinterSettings.Copies = 1
  $document.DocumentName = 'BillFlow label row'
  $document.OriginAtMargins = $false
  $document.PrintController = New-Object System.Drawing.Printing.StandardPrintController
  $document.DefaultPageSettings.Margins = [System.Drawing.Printing.Margins]::new(0, 0, 0, 0)
  $document.DefaultPageSettings.Landscape = $false
  $paper = [System.Drawing.Printing.PaperSize]::new('BillFlow 4x1.12 in', 400, 112)
  $document.DefaultPageSettings.PaperSize = $paper

  $offsetXmm = [double]$request.offsetsMm.x
  $offsetYmm = [double]$request.offsetsMm.y
  if ([double]::IsNaN($offsetXmm) -or [double]::IsInfinity($offsetXmm) -or
      [double]::IsNaN($offsetYmm) -or [double]::IsInfinity($offsetYmm) -or
      [Math]::Abs($offsetXmm) -gt 10 -or [Math]::Abs($offsetYmm) -gt 10) {
    throw 'Configured print offsets are invalid.'
  }
  $script:billflowOffsetXpx = [single]($offsetXmm * 203.0 / 25.4)
  $script:billflowOffsetYpx = [single]($offsetYmm * 203.0 / 25.4)
  $script:billflowImages = $images
  $script:billflowPageIndex = 0
  $document.add_PrintPage({
    param($sender, $eventArgs)
    $graphics = $eventArgs.Graphics
    $graphics.PageUnit = [System.Drawing.GraphicsUnit]::Pixel
    $graphics.TranslateTransform($script:billflowOffsetXpx, $script:billflowOffsetYpx)
    $graphics.DrawImage($script:billflowImages[$script:billflowPageIndex], 0, 0, 812, 228)
    $graphics.ResetTransform()
    $script:billflowPageIndex++
    $eventArgs.HasMorePages = $script:billflowPageIndex -lt $script:billflowImages.Count
  })

  $document.Print()
  $document.Dispose()
  foreach ($image in $images) { $image.Dispose() }
  foreach ($stream in $streams) { $stream.Dispose() }
  [Console]::Out.WriteLine((@{ ok = $true; submittedRows = $images.Count; jobId = $null } | ConvertTo-Json -Compress))
  exit 0
} catch {
  $message = $_.Exception.Message
  [Console]::Out.WriteLine((@{ ok = $false; error = $message } | ConvertTo-Json -Compress))
  exit 1
}
`;

function createPrinterAdapter(config, options = {}) {
  const platform = options.platform || process.platform;
  const executable = options.executable || 'powershell.exe';
  const timeoutMs = options.timeoutMs || 60000;

  function invoke(operation, extra = {}) {
    if (platform !== 'win32') {
      const error = new Error('Windows printing is available only on Windows.');
      error.code = 'WINDOWS_ONLY';
      error.statusCode = 503;
      return Promise.reject(error);
    }

    const encodedScript = Buffer.from(POWERSHELL_SCRIPT, 'utf16le').toString('base64');
    const child = spawn(executable, [
      '-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-EncodedCommand', encodedScript
    ], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });

    return new Promise((resolve, reject) => {
      let stdout = '';
      let stderr = '';
      let finished = false;
      const timer = setTimeout(() => {
        finish(new Error('Windows print helper timed out.'));
        child.kill();
      }, timeoutMs);

      function finish(error, result) {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        if (error) {
          error.code = error.code || 'PRINT_HELPER_FAILED';
          error.statusCode = error.statusCode || 502;
          reject(error);
        } else {
          resolve(result);
        }
      }

      child.stdout.setEncoding('utf8');
      child.stderr.setEncoding('utf8');
      child.stdout.on('data', (chunk) => {
        stdout += chunk;
        if (stdout.length > 1024 * 1024) {
          finish(new Error('Windows print helper returned excessive output.'));
          child.kill();
        }
      });
      child.stderr.on('data', (chunk) => {
        stderr += chunk;
        if (stderr.length > 64 * 1024) stderr = stderr.slice(-64 * 1024);
      });
      child.on('error', (error) => finish(new Error(`Could not start Windows print helper: ${error.message}`)));
      child.on('close', (code) => {
        if (finished) return;
        let response;
        try {
          const lines = stdout.trim().split(/\r?\n/);
          response = JSON.parse(lines[lines.length - 1]);
        } catch {
          const detail = stderr.trim();
          finish(new Error(detail ? `Windows print helper failed: ${detail}` : 'Windows print helper returned an invalid response.'));
          return;
        }
        if (!response.ok || code !== 0) {
          const error = new Error(response.error || stderr.trim() || 'Windows print submission failed.');
          error.code = 'PRINTER_SUBMISSION_FAILED';
          error.statusCode = 503;
          finish(error);
          return;
        }
        finish(null, response);
      });

      child.stdin.end(JSON.stringify({
        operation,
        printerQueue: config.printerQueue,
        ...extra
      }));
    });
  }

  return {
    getStatus() {
      return invoke('status');
    },
    print(payload) {
      return invoke('print', { images: payload.images, offsetsMm: config.offsetsMm });
    }
  };
}

module.exports = { createPrinterAdapter };
