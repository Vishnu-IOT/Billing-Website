import React, { useRef } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Button } from '../ui';
import { formatCurrency } from '../../utils/currency';

const RETURN_CONDITION_LABELS = {
  GOOD: 'Good / Resalable',
  DAMAGED: 'Damaged',
  EXPIRED: 'Expired',
};

const RETURN_RECEIPT_STYLES = `
  .sales-return-thermal {
    width: 100%;
    padding: 2mm;
    color: #111;
    background: #fff;
    font: 10px/1.3 Arial, sans-serif;
    text-align: left;
  }
  .return-thermal-header,
  .return-thermal-qr,
  .return-thermal-footer {
    text-align: center;
  }
  .return-thermal-store {
    margin: 0;
    font-size: 15px;
    font-weight: 700;
    line-height: 1.2;
    overflow-wrap: anywhere;
  }
  .return-thermal-title {
    margin: 3px 0 0;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
  }
  .return-thermal-divider {
    margin: 6px 0;
    border-top: 1px dashed #111;
  }
  .return-thermal-row {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 6px;
    text-align: left;
  }
  .return-thermal-row > :first-child {
    min-width: 0;
  }
  .return-thermal-row > :last-child {
    flex: 0 0 auto;
    text-align: right;
  }
  .return-thermal-meta {
    display: grid;
    gap: 2px;
    font-size: 9px;
  }
  .return-thermal-items-heading {
    display: flex;
    justify-content: space-between;
    gap: 6px;
    margin-bottom: 2px;
    font-size: 9px;
    font-weight: 700;
    text-transform: uppercase;
  }
  .return-thermal-item {
    padding: 4px 0;
    border-bottom: 1px dashed #aaa;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  .return-thermal-item-main {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: start;
    gap: 6px;
  }
  .return-thermal-item-name {
    min-width: 0;
    font-weight: 700;
    overflow-wrap: anywhere;
  }
  .return-thermal-item-amount {
    white-space: nowrap;
    font-weight: 700;
  }
  .return-thermal-item-details {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 8px;
    margin-top: 2px;
    color: #333;
    font-size: 9px;
    overflow-wrap: anywhere;
  }
  .return-thermal-item-status {
    margin-top: 2px;
    font-size: 8px;
    overflow-wrap: anywhere;
  }
  .return-thermal-total {
    margin-top: 3px;
  }
  .return-thermal-credit {
    margin-top: 5px;
    padding: 6px;
    border: 1px solid #111;
    font-size: 12px;
    font-weight: 700;
  }
  .return-thermal-qr {
    margin: 8px auto 3px;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  .return-thermal-code {
    font: 9px monospace;
    overflow-wrap: anywhere;
    text-align: center;
  }
  .return-thermal-footer {
    margin: 6px 0 0;
    font-size: 9px;
    font-weight: 700;
  }
`;

function getPrintStyles(printerWidth) {
  return `
    @page { size: ${printerWidth === '58' ? '58mm' : '80mm'} auto; margin: 2mm; }
    * { box-sizing: border-box; }
    body { margin: 0; color: #111; font: 10px/1.3 Arial, sans-serif; }
    .sales-return-thermal {
      width: 100% !important;
      max-width: 100%;
      margin: 0 !important;
      border: 0 !important;
    }
    ${RETURN_RECEIPT_STYLES}
  `;
}

export default function ThermalSalesReturnBill({
  receipt,
  company,
  printerWidth = '80',
  onPrintError,
}) {
  const receiptRef = useRef(null);
  if (!receipt) return null;

  function handlePrint() {
    if (!receiptRef.current) {
      onPrintError?.('Return receipt is not ready to print');
      return;
    }

    const printWindow = window.open('', '_blank', 'width=420,height=720');
    if (!printWindow) {
      onPrintError?.('Allow pop-ups to print the return receipt');
      return;
    }

    const style = printWindow.document.createElement('style');
    style.textContent = getPrintStyles(printerWidth);
    printWindow.document.head.appendChild(style);
    printWindow.document.title = `Return ${receipt.code}`;
    printWindow.document.body.appendChild(receiptRef.current.cloneNode(true));
    printWindow.focus();
    window.setTimeout(() => {
      try {
        printWindow.print();
        printWindow.close();
      } catch (error) {
        printWindow.close();
        onPrintError?.(error.message || 'Failed to print return receipt');
      }
    }, 250);
  }

  const storeName = company?.legal_name || company?.companyName || 'Store';
  const issuedDate = receipt.createdAt
    ? new Date(receipt.createdAt).toLocaleString('en-IN')
    : new Date().toLocaleString('en-IN');

  return (
    <section className="card" style={{ padding: 'var(--sp-4)' }}>
      <style>{RETURN_RECEIPT_STYLES}</style>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 'var(--sp-3)',
          marginBottom: 'var(--sp-4)',
        }}
      >
        <div>
          <h2 style={{ margin: 0 }}>
            {Number(receipt.totalAmount) > 0
              ? 'Return credit created'
              : 'Return recorded'}
          </h2>
          <p className="text-muted" style={{ margin: '4px 0 0' }}>
            Scan this QR code at B2C checkout. Any unused credit remains available.
          </p>
        </div>
        <Button variant="primary" onClick={handlePrint}>
          Print Thermal Return Bill
        </Button>
      </div>

      <div
        ref={receiptRef}
        className="sales-return-thermal"
        style={{
          width: printerWidth === '58' ? '220px' : '300px',
          maxWidth: '100%',
          margin: '0 auto',
          border: '1px dashed var(--border-strong)',
        }}
      >
        <header className="return-thermal-header">
          <h2 className="return-thermal-store">{storeName}</h2>
          <p className="return-thermal-title">SALES RETURN RECEIPT</p>
        </header>
        <div className="return-thermal-divider" />
        <div className="return-thermal-meta">
          <div className="return-thermal-row">
            <strong>Return No.</strong>
            <span>{receipt.code}</span>
          </div>
          <div className="return-thermal-row">
            <span>Original Bill</span>
            <span>{receipt.sourceInvoiceNumber}</span>
          </div>
          <div className="return-thermal-row">
            <span>Issued</span>
            <span>{issuedDate}</span>
          </div>
        </div>
        <div className="return-thermal-divider" />
        <div className="return-thermal-items-heading">
          <span>Returned items ({(receipt.items || []).length})</span>
          <span>Value</span>
        </div>
        {(receipt.items || []).map((item, index) => (
          <div
            className="return-thermal-item"
            key={`${item.quickSaleItemId || item.saleItemId || index}-${index}`}
          >
            <div className="return-thermal-item-main">
              <span className="return-thermal-item-name">{item.productName}</span>
              <span className="return-thermal-item-amount">
                {formatCurrency(item.returnedAmount)}
              </span>
            </div>
            {item.itemType === 'QUICK_SALE' && (
              <div className="return-thermal-item-status">
                QUICK SALE · {item.gstVerificationStatus === 'GST_PENDING'
                  ? 'GST PENDING VERIFICATION'
                  : item.gstVerificationStatus === 'GST_VERIFIED'
                    ? 'GST VERIFIED'
                    : 'GST STATUS UNAVAILABLE'}
              </div>
            )}
            {item.itemType === 'PRODUCT' && (
              <div className="return-thermal-item-status">
                {RETURN_CONDITION_LABELS[item.returnCondition] || 'Good / Resalable'}
              </div>
            )}
            <div className="return-thermal-item-details">
              <span>Qty {item.quantity} {item.quantityUnit || 'PCS'}</span>
              {item.batchNumber && <span>Batch {item.batchNumber}</span>}
            </div>
          </div>
        ))}
        <div className="return-thermal-divider" />
        <div className="return-thermal-row return-thermal-total">
          <span>Returned value</span>
          <span>{formatCurrency(receipt.grossReturnedAmount || 0)}</span>
        </div>
        {Number(receipt.returnCreditRestoredAmount) > 0 && (
          <div className="return-thermal-row return-thermal-total">
            <span>Original return credit restored</span>
            <span>{formatCurrency(receipt.returnCreditRestoredAmount)}</span>
          </div>
        )}
        {Number(receipt.loyaltyRedemptionRestoredAmount) > 0 && (
          <div className="return-thermal-row return-thermal-total">
            <span>Loyalty value restored</span>
            <span>{formatCurrency(receipt.loyaltyRedemptionRestoredAmount)}</span>
          </div>
        )}
        {Number(receipt.loyaltyPointsRestored) > 0 && (
          <div className="return-thermal-row return-thermal-total">
            <span>Loyalty points restored</span>
            <span>{Number(receipt.loyaltyPointsRestored)}</span>
          </div>
        )}
        <div className="return-thermal-row return-thermal-credit">
          <strong>Credit issued</strong>
          <strong>{formatCurrency(receipt.totalAmount)}</strong>
        </div>
        <div className="return-thermal-row return-thermal-total">
          <span>Balance at issue</span>
          <span>{formatCurrency(receipt.remainingAmount)}</span>
        </div>
        {receipt.reason && (
          <p className="return-thermal-item-status">Reason: {receipt.reason}</p>
        )}
        <div className="return-thermal-qr">
          <QRCodeSVG
            value={`RETURN-CREDIT:${receipt.code}`}
            size={printerWidth === '58' ? 84 : 96}
            level="M"
          />
        </div>
        <div className="return-thermal-code">RETURN-CREDIT:{receipt.code}</div>
        <div className="return-thermal-divider" />
        <p className="return-thermal-footer">
          {Number(receipt.totalAmount) > 0
            ? 'Present this QR code at B2C checkout'
            : 'Return recorded — no credit was due'}
        </p>
      </div>
    </section>
  );
}
