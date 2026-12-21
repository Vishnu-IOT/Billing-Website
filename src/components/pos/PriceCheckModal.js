import React, { useEffect, useMemo, useState } from 'react';
import { FiCheckCircle, FiPackage, FiX } from 'react-icons/fi';
import { formatCurrency } from '../../utils/currency';
import { formatQuantity, isWeightProduct } from '../../utils/quantityUnits';
import { allocatePriceGroupQuantity } from '../../utils/priceCheck';
import { Kbd } from './posTerminal';

export default function PriceCheckModal({
  open,
  product,
  groups = [],
  loading = false,
  error = '',
  onConfirm,
  onCancel,
}) {
  const [selectedKey, setSelectedKey] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [quantityError, setQuantityError] = useState('');
  const quantityRef = React.useRef(null);
  const weightProduct = isWeightProduct(product);
  const selectedGroup = useMemo(
    () => groups.find((group) => group.key === selectedKey) || null,
    [groups, selectedKey],
  );

  useEffect(() => {
    if (!open) return;
    setSelectedKey(groups[0]?.key || '');
    setQuantity('1');
    setQuantityError('');
  }, [open, groups]);

  useEffect(() => {
    if (open && selectedGroup && !loading) quantityRef.current?.focus();
  }, [open, selectedGroup, loading]);

  if (!open) return null;

  const requestedQuantity = Number(quantity);
  const quantityValid =
    Number.isFinite(requestedQuantity) &&
    requestedQuantity > 0 &&
    (weightProduct || Number.isInteger(requestedQuantity)) &&
    requestedQuantity <= Number(selectedGroup?.availableQuantity || 0) + 0.001;
  const allocations = quantityValid
    ? allocatePriceGroupQuantity(selectedGroup, requestedQuantity)
    : null;

  const confirm = () => {
    if (loading || !selectedGroup) return;
    if (!quantityValid || !allocations) {
      setQuantityError(
        requestedQuantity > Number(selectedGroup.availableQuantity)
          ? 'Requested quantity exceeds stock for this MRP and price.'
          : 'Enter a valid quantity.',
      );
      return;
    }
    onConfirm({ group: selectedGroup, quantity: requestedQuantity, batchAllocations: allocations });
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onCancel();
    } else if (
      event.key === 'Enter' &&
      event.target.tagName !== 'BUTTON' &&
      event.target.type !== 'radio'
    ) {
      event.preventDefault();
      confirm();
    }
  };

  return (
    <div
      className="bf-price-check"
      role="dialog"
      aria-modal="false"
      aria-label={`Price check for ${product?.name || 'product'}`}
      onKeyDown={handleKeyDown}
    >
      <header className="bf-price-check__header">
        <div className="bf-price-check__logo"><FiPackage /></div>
        <div className="bf-price-check__headtext">
          <h2 className="bf-price-check__title">PRICE CHECK</h2>
          <div className="bf-price-check__meta">
            {product?.name || 'Product'}
            {product?.barcode ? ` · ${product.barcode}` : ''}
          </div>
        </div>
        <button
          type="button"
          className="bf-price-check__close"
          onClick={onCancel}
          aria-label="Close price check"
        >
          <FiX />
        </button>
      </header>

      <div className="bf-price-check__body">
        {loading ? (
          <div role="status" className="bf-hint">Checking current batch prices and stock…</div>
        ) : error ? (
          <div role="alert" className="bf-error">{error}</div>
        ) : groups.length === 0 ? (
          <div role="status" className="bf-hint">No eligible batch stock is available.</div>
        ) : (
          <>
            <section>
              <div className="bf-price-check__section-head">
                <span className="bf-label">SELECT MRP / SELLING PRICE</span>
                <span className="bf-price-check__tier-count">{groups.length} TIERS</span>
              </div>
              <div className="bf-price-check__tiers">
                {groups.map((group) => (
                  <label
                    key={group.key}
                    className={`bf-price-check__tier${group.key === selectedKey ? ' is-selected' : ''}`}
                  >
                    <input
                      type="radio"
                      name="price-check-group"
                      value={group.key}
                      checked={group.key === selectedKey}
                      onChange={() => {
                        setSelectedKey(group.key);
                        setQuantityError('');
                      }}
                    />
                    <span className="bf-price-check__prices">
                      <strong>MRP {formatCurrency(group.mrp)}</strong>
                      <span>Sell {formatCurrency(group.salePrice)}</span>
                    </span>
                    <span className="bf-price-check__availability">
                      {formatQuantity(group.availableQuantity)} {weightProduct ? 'KG' : 'PCS'}
                      {' · '}
                      {group.batches.length} batch{group.batches.length === 1 ? '' : 'es'}
                    </span>
                  </label>
                ))}
              </div>
            </section>

            {selectedGroup && (
              <section className="bf-price-check__selected">
                <div className="bf-price-check__selected-copy">
                  <span>
                    Selected: <strong>{formatCurrency(selectedGroup.salePrice)}</strong>
                  </span>
                  <span>
                    Available:{' '}
                    <strong>
                      {formatQuantity(selectedGroup.availableQuantity)} {weightProduct ? 'KG' : 'PCS'}
                    </strong>
                  </span>
                </div>
                <label className="bf-price-check__quantity-label" htmlFor="price-check-quantity">
                  QTY
                </label>
                <input
                  ref={quantityRef}
                  id="price-check-quantity"
                  className="bf-price-check__quantity"
                  type="number"
                  min={weightProduct ? '0.001' : '1'}
                  max={selectedGroup.availableQuantity}
                  step={weightProduct ? '0.001' : '1'}
                  value={quantity}
                  onChange={(event) => {
                    setQuantity(event.target.value);
                    setQuantityError('');
                  }}
                  aria-invalid={Boolean(quantityError)}
                />
                {quantityError && <div className="bf-error" role="alert">{quantityError}</div>}
                {!quantityError && requestedQuantity > selectedGroup.availableQuantity && (
                  <div className="bf-error" role="alert">Requested quantity exceeds stock for this price group.</div>
                )}
                {!quantityError && quantity.trim() && !Number.isFinite(requestedQuantity) && (
                  <div className="bf-error" role="alert">Enter a valid quantity.</div>
                )}
              </section>
            )}
          </>
        )}
      </div>

      <footer className="bf-price-check__footer">
        <button type="button" className="bf-btn bf-btn--ghost" onClick={onCancel}>
          CANCEL <Kbd>ESC</Kbd>
        </button>
        <span className="bf-spacer" />
        <button
          type="button"
          className="bf-btn bf-btn--blue bf-price-check__add"
          onClick={confirm}
          disabled={loading || !selectedGroup || !quantityValid || !allocations}
        >
          <FiCheckCircle /> ADD TO BILL <Kbd>ENTER</Kbd>
        </button>
      </footer>
    </div>
  );
}
