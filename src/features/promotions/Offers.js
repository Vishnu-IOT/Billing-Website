import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FiArchive,
  FiChevronDown,
  FiEdit2,
  FiPlus,
  FiRefreshCw,
  FiSearch,
  FiTag,
  FiX,
} from "react-icons/fi";
import useAppStore from "../../store/appStore";
import { Button, ToastContainer } from "../../components/ui";
import { useToast } from "../../hooks/useToast";
import { formatCurrency } from "../../utils/currency";
import DateInput from "../../components/shared/DateInput";
import {
  archivePromotionOfferAPI,
  createPromotionOfferAPI,
  fetchPromotionOffersAPI,
  updatePromotionOfferAPI,
} from "../../api/promotions";
import { fetchProductBatchesAPI } from "../../api/products";
import "./Offers.css";

const OFFER_TYPES = [
  ["BUY_X_GET_Y_FREE", "Buy X Get Y Free"],
  ["BUY_X_GET_Y_FREE_FIXED", "Buy X Get Y Free (Fixed)"],
  ["BUY_N_GET_M_FREE", "Buy N Get M Free"],
  ["PERCENTAGE_DISCOUNT", "Percentage discount"],
  ["FLAT_DISCOUNT", "Flat discount"],
  ["SPECIAL_PRICE", "Special price"],
  ["FREE_GIFT", "Free gift"],
];

const EMPTY_FORM = {
  id: null,
  name: "",
  offerType: "BUY_X_GET_Y_FREE",
  targetType: "product",
  productId: "",
  batchIds: [],
  categoryId: "",
  buyQuantity: "1",
  freeQuantity: "1",
  discountPercentage: "",
  discountAmount: "",
  specialPrice: "",
  giftProductId: "",
  eligibleBillType: "BOTH",
  priority: "20",
  startDate: "",
  endDate: "",
  isActive: true,
};

function dateValue(value) {
  return value ? String(value).slice(0, 10) : "";
}

function offerTarget(offer, products, categories) {
  let target = "";
  if (offer.Product?.name || offer.product?.name) {
    target = offer.Product?.name || offer.product.name;
  } else if (offer.Category?.name || offer.category?.name) {
    target = `Category: ${offer.Category?.name || offer.category.name}`;
  } else {
    const product = products.find(
      (entry) => String(entry.id || entry._id) === String(offer.productId),
    );
    if (product) {
      target = product.name;
    } else {
      const category = categories.find(
        (entry) => String(entry.id || entry._id) === String(offer.categoryId),
      );
      target = category ? `Category: ${category.name}` : "—";
    }
  }
  const batchIds = Array.isArray(offer.batchIds) && offer.batchIds.length
    ? offer.batchIds
    : offer.batchId ? [offer.batchId] : [];
  if (batchIds.length === 1) {
    const batchName = offer.batch?.batchNumber || offer.batchNumber || `Batch ${batchIds[0]}`;
    return `${target} · Batch: ${batchName}`;
  }
  if (batchIds.length > 1) return `${target} · ${batchIds.length} eligible batches`;
  return target;
}

function offerSummary(offer) {
  switch (offer.offerType) {
    case "BUY_X_GET_Y_FREE":
    case "BUY_X_GET_Y_FREE_FIXED":
    case "BUY_N_GET_M_FREE":
      return `Buy ${offer.buyQuantity}, get ${offer.freeQuantity} free`;
    case "PERCENTAGE_DISCOUNT":
      return `${Number(offer.discountPercentage ?? offer.discountValue) || 0}% off`;
    case "FLAT_DISCOUNT":
      return `${formatCurrency(offer.discountAmount ?? offer.discountValue ?? 0)} off`;
    case "SPECIAL_PRICE":
      return `Special price ${formatCurrency(offer.specialPrice ?? 0)}`;
    case "FREE_GIFT":
      return `Buy ${offer.buyQuantity ?? 1}, get ${offer.giftQuantity ?? offer.freeQuantity ?? 1} gift`;
    default:
      return offer.offerType;
  }
}

function EligibleBatchDropdown({
  batches,
  value,
  onChange,
  disabled,
  loading,
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const selectedIds = value.map(String);
  const selectedBatches = batches.filter((batch) =>
    selectedIds.includes(String(batch.id)),
  );
  const filteredBatches = batches.filter((batch) =>
    String(batch.batchNumber || `Batch ${batch.id}`)
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );

  useEffect(() => {
    if (!open) return undefined;
    const handlePointerDown = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [open]);

  function toggleBatch(batchId) {
    const id = String(batchId);
    onChange(
      selectedIds.includes(id)
        ? selectedIds.filter((selectedId) => selectedId !== id)
        : [...selectedIds, id],
    );
  }

  return (
    <div
      className={`offers-batch-picker${open ? " is-open" : ""}`}
      ref={rootRef}
    >
      <span className="form-label" id="eligible-batches-label">
        Eligible batches (optional)
      </span>
      <button
        ref={triggerRef}
        type="button"
        className="offers-batch-trigger"
        aria-label="Eligible batches (optional)"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls="eligible-batches-menu"
        disabled={disabled}
        onClick={() => setOpen((isOpen) => !isOpen)}
      >
        <span className={selectedIds.length ? "" : "is-placeholder"}>
          {selectedIds.length
            ? `${selectedIds.length} batch${selectedIds.length === 1 ? "" : "es"} selected`
            : loading
              ? "Loading batches…"
              : "Any batch"}
        </span>
        <FiChevronDown aria-hidden="true" />
      </button>
      {selectedBatches.length > 0 && (
        <div className="offers-batch-chips" aria-label="Selected batches">
          {selectedBatches.map((batch) => (
            <span className="offers-batch-chip" key={batch.id}>
              {batch.batchNumber || `Batch ${batch.id}`}
              <button
                type="button"
                aria-label={`Remove batch ${batch.batchNumber || batch.id}`}
                onClick={() => toggleBatch(batch.id)}
                disabled={disabled}
              >
                <FiX aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}
      {open && (
        <div
          className="offers-batch-menu"
          id="eligible-batches-menu"
          aria-labelledby="eligible-batches-label"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setOpen(false);
              triggerRef.current?.focus();
            }
          }}
        >
          <label className="offers-batch-search">
            <FiSearch aria-hidden="true" />
            <input
              type="search"
              aria-label="Search batches"
              placeholder="Search batch number"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              autoFocus
            />
          </label>
          <div className="offers-batch-options">
            {loading ? (
              <span className="offers-batch-empty" role="status">
                Loading batches…
              </span>
            ) : filteredBatches.length === 0 ? (
              <span className="offers-batch-empty">
                {batches.length ? "No matching batches" : "No batches available"}
              </span>
            ) : (
              filteredBatches.map((batch) => {
                const batchId = String(batch.id);
                const batchName = batch.batchNumber || `Batch ${batch.id}`;
                const quantity =
                  batch.availableQuantity ?? batch.quantity;
                return (
                  <label className="offers-batch-option" key={batch.id}>
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(batchId)}
                      onChange={() => toggleBatch(batchId)}
                    />
                    <span className="offers-batch-option__details">
                      <strong>{batchName}</strong>
                      <small>
                        {quantity != null ? `${quantity} available` : `Batch #${batch.id}`}
                        {batch.expiryDate
                          ? ` · Expires ${dateValue(batch.expiryDate)}`
                          : ""}
                      </small>
                    </span>
                  </label>
                );
              })
            )}
          </div>
          <footer className="offers-batch-menu-footer">
            <span>
              {selectedIds.length
                ? `${selectedIds.length} selected`
                : "No batch restriction"}
            </span>
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => onChange([])}
                disabled={disabled}
              >
                Clear
              </button>
            )}
          </footer>
        </div>
      )}
    </div>
  );
}

export default function Offers() {
  const products = useAppStore((state) => state.products || []);
  const categories = useAppStore((state) => state.categories || []);
  const toast = useToast();
  const [offers, setOffers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);
  const [formOpen, setFormOpen] = useState(false);
  const [productBatches, setProductBatches] = useState([]);
  const [loadingProductBatches, setLoadingProductBatches] = useState(false);
  const [search, setSearch] = useState("");

  const loadOffers = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const response = await fetchPromotionOffersAPI();
      const data = response?.data?.data || response?.data || response;
      setOffers(Array.isArray(data) ? data : []);
    } catch (error) {
      setLoadError(error.message || "Failed to load offers");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOffers();
  }, [loadOffers]);

  useEffect(() => {
    if (!formOpen || form.targetType !== "product" || !form.productId) {
      setProductBatches([]);
      return undefined;
    }
    let active = true;
    setLoadingProductBatches(true);
    fetchProductBatchesAPI(form.productId)
      .then((response) => {
        const batches = response?.data?.data || response?.data || response;
        if (active) setProductBatches(Array.isArray(batches) ? batches : []);
      })
      .catch(() => {
        if (active) setProductBatches([]);
      })
      .finally(() => {
        if (active) setLoadingProductBatches(false);
      });
    return () => {
      active = false;
    };
  }, [formOpen, form.targetType, form.productId]);

  const filteredOffers = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return offers;
    return offers.filter((offer) =>
      [
        offer.name,
        offer.offerType,
        offerTarget(offer, products, categories),
      ].some((value) =>
        String(value || "")
          .toLowerCase()
          .includes(query),
      ),
    );
  }, [offers, search, products, categories]);

  const isQuantityOffer = form.offerType.startsWith("BUY_");
  const isDiscountOffer = form.offerType === "PERCENTAGE_DISCOUNT";
  const isFlatOffer = form.offerType === "FLAT_DISCOUNT";
  const isSpecialPrice = form.offerType === "SPECIAL_PRICE";
  const isGiftOffer = form.offerType === "FREE_GIFT";
  const hasQuantityThreshold = isQuantityOffer || isGiftOffer;
  const supportsGiftProduct = isQuantityOffer || isGiftOffer;

  function openCreate() {
    setForm({ ...EMPTY_FORM });
    setFormOpen(true);
  }

  function openEdit(offer) {
    setForm({
      ...EMPTY_FORM,
      ...offer,
      id: offer.id,
      targetType: offer.productId ? "product" : "category",
      productId: offer.productId ? String(offer.productId) : "",
      batchIds: (Array.isArray(offer.batchIds) && offer.batchIds.length
        ? offer.batchIds
        : offer.batchId ? [offer.batchId] : []).map(String),
      categoryId: offer.categoryId ? String(offer.categoryId) : "",
      giftProductId: offer.giftProductId ? String(offer.giftProductId) : "",
      buyQuantity: String(offer.buyQuantity ?? 1),
      freeQuantity: String(
        offer.offerType === "FREE_GIFT"
          ? (offer.giftQuantity ?? offer.freeQuantity ?? 1)
          : (offer.freeQuantity ?? 1),
      ),
      discountPercentage: String(offer.discountPercentage ?? ""),
      discountAmount: String(offer.discountAmount ?? ""),
      specialPrice: String(offer.specialPrice ?? ""),
      priority: String(offer.priority ?? 0),
      startDate: dateValue(offer.startDate),
      endDate: dateValue(offer.endDate),
      isActive: Boolean(offer.isActive),
    });
    setFormOpen(true);
  }

  function buildPayload() {
    const isGiftOffer = form.offerType === "FREE_GIFT";
    return {
      name: form.name.trim(),
      offerType: form.offerType,
      productId: form.targetType === "product" ? Number(form.productId) : null,
      batchIds: form.targetType === "product"
        ? form.batchIds.map(Number)
        : [],
      batchId: form.targetType === "product" && form.batchIds.length === 1
        ? Number(form.batchIds[0])
        : null,
      categoryId:
        form.targetType === "category" ? Number(form.categoryId) : null,
      buyQuantity: Number(form.buyQuantity || 1),
      freeQuantity: isGiftOffer ? 0 : Number(form.freeQuantity || 0),
      discountPercentage: Number(form.discountPercentage || 0),
      discountAmount: Number(form.discountAmount || 0),
      specialPrice: form.specialPrice === "" ? null : Number(form.specialPrice),
      giftProductId: form.giftProductId ? Number(form.giftProductId) : null,
      giftQuantity: isGiftOffer
        ? Number(form.freeQuantity || 0)
        : Number(form.freeQuantity || 1),
      eligibleBillType: form.eligibleBillType,
      priority: Number(form.priority || 0),
      startDate: form.startDate || null,
      endDate: form.endDate || null,
      isActive: Boolean(form.isActive),
    };
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!form.name.trim()) return toast.error("Offer name is required");
    if (form.targetType === "product" && !form.productId)
      return toast.error("Select a product");
    if (form.targetType === "category" && !form.categoryId)
      return toast.error("Select a category");
    if (form.startDate && form.endDate && form.startDate > form.endDate) {
      return toast.error("End date must be on or after the start date");
    }
    if (
      isQuantityOffer &&
      (Number(form.buyQuantity) <= 0 || Number(form.freeQuantity) <= 0)
    ) {
      return toast.error("Buy and free quantities must be greater than zero");
    }
    if (isGiftOffer && Number(form.buyQuantity) <= 0) {
      return toast.error("Gift qualifying quantity must be greater than zero");
    }
    if (isGiftOffer && Number(form.freeQuantity) <= 0) {
      return toast.error("Gift quantity must be greater than zero");
    }
    if (isGiftOffer && !form.giftProductId)
      return toast.error("Select a gift product");

    setSaving(true);
    try {
      const payload = buildPayload();
      if (form.id) {
        await updatePromotionOfferAPI(form.id, payload);
        toast.success("Offer updated");
      } else {
        await createPromotionOfferAPI(payload);
        toast.success("Offer created");
      }
      setFormOpen(false);
      await loadOffers();
    } catch (error) {
      toast.error(error.message || "Could not save offer");
    } finally {
      setSaving(false);
    }
  }

  async function toggleOffer(offer) {
    try {
      await updatePromotionOfferAPI(offer.id, { isActive: !offer.isActive });
      toast.success(offer.isActive ? "Offer deactivated" : "Offer activated");
      await loadOffers();
    } catch (error) {
      toast.error(error.message || "Could not change offer status");
    }
  }

  async function archiveOffer(offer) {
    if (
      !window.confirm(
        `Archive “${offer.name}”? Existing sale history will remain unchanged.`,
      )
    )
      return;
    try {
      await archivePromotionOfferAPI(offer.id);
      toast.success("Offer archived");
      await loadOffers();
    } catch (error) {
      toast.error(error.message || "Could not archive offer");
    }
  }

  return (
    <main className="offers-page">
      <ToastContainer toasts={toast.toasts} />
      <header className="offers-header">
        <div>
          <span className="offers-kicker">PRICING MANAGEMENT</span>
          <h1>Offers</h1>
          <p>Offers are validated by the backend at POS checkout.</p>
        </div>
        <Button variant="primary" onClick={openCreate}>
          <FiPlus aria-hidden="true" /> New offer
        </Button>
      </header>

      <section className="offers-toolbar" aria-label="Offer controls">
        <input
          type="search"
          className="form-input offers-search"
          placeholder="Search offers, products, or types"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <Button variant="secondary" onClick={loadOffers} loading={loading}>
          <FiRefreshCw aria-hidden="true" /> Refresh
        </Button>
      </section>

      {loadError ? (
        <div className="offers-state offers-error" role="alert">
          <strong>Could not load offers.</strong> {loadError}
        </div>
      ) : loading ? (
        <div className="offers-state" role="status">
          Loading offers…
        </div>
      ) : filteredOffers.length === 0 ? (
        <div className="offers-state">
          <FiTag aria-hidden="true" />
          <strong>
            {offers.length ? "No matching offers" : "No offers configured"}
          </strong>
          {!offers.length && (
            <span>
              Create an offer here, then let POS apply it using the backend
              promotion engine.
            </span>
          )}
        </div>
      ) : (
        <div className="offers-table-wrap">
          <table className="offers-table">
            <thead>
              <tr>
                <th>Offer</th>
                <th>Applies To</th>
                <th>Rule</th>
                <th>Bill Type</th>
                <th>Validity</th>
                <th>Status</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {filteredOffers.map((offer) => (
                <tr key={offer.id}>
                  <td>
                    <strong>{offer.name}</strong>
                    <span className="offers-subline">{offer.offerType}</span>
                  </td>
                  <td>{offerTarget(offer, products, categories)}</td>
                  <td>{offerSummary(offer)}</td>
                  <td>{offer.eligibleBillType || "BOTH"}</td>
                  <td>
                    {dateValue(offer.startDate) || "Any"} –{" "}
                    {dateValue(offer.endDate) || "Any"}
                  </td>
                  <td>
                    <span
                      className={`offers-status ${offer.isActive ? "is-active" : "is-inactive"}`}
                    >
                      {offer.isActive ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td>
                    <div className="offers-actions">
                      <button
                        type="button"
                        title="Edit offer"
                        aria-label={`Edit ${offer.name}`}
                        onClick={() => openEdit(offer)}
                      >
                        <FiEdit2 />
                      </button>
                      <button
                        type="button"
                        title={
                          offer.isActive ? "Deactivate offer" : "Activate offer"
                        }
                        onClick={() => toggleOffer(offer)}
                      >
                        {offer.isActive ? "Deactivate" : "Activate"}
                      </button>
                      <button
                        type="button"
                        title="Archive offer"
                        aria-label={`Archive ${offer.name}`}
                        onClick={() => archiveOffer(offer)}
                      >
                        <FiArchive />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {formOpen && (
        <div
          className="offers-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving)
              setFormOpen(false);
          }}
        >
          <section
            className="offers-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="offer-form-title"
          >
            <header className="offers-modal-header">
              <div>
                <span className="offers-kicker">REGULAR OFFER</span>
                <h2 id="offer-form-title">
                  {form.id ? "Edit offer" : "New offer"}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close offer form"
                onClick={() => setFormOpen(false)}
                disabled={saving}
              >
                ×
              </button>
            </header>
            <form onSubmit={handleSubmit}>
              <div className="offers-form-grid">
                <label className="form-group offers-field-wide">
                  <span className="form-label">Offer name *</span>
                  <input
                    className="form-input"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    required
                  />
                </label>
                <label className="form-group">
                  <span className="form-label">Offer type *</span>
                  <select
                    className="form-select"
                    value={form.offerType}
                    onChange={(e) =>
                      setForm({ ...form, offerType: e.target.value })
                    }
                  >
                    {OFFER_TYPES.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="form-group">
                  <span className="form-label">Applies to *</span>
                  <select
                    className="form-select"
                    value={form.targetType}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        targetType: e.target.value,
                        productId: "",
                        batchIds: [],
                        categoryId: "",
                      })
                    }
                  >
                    <option value="product">Product</option>
                    <option value="category">Category</option>
                  </select>
                </label>
                {form.targetType === "product" ? (
                  <label className="form-group offers-field-wide">
                    <span className="form-label">Product *</span>
                    <select
                      className="form-select"
                      value={form.productId}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          productId: e.target.value,
                          batchIds: [],
                        })
                      }
                      required
                    >
                      <option value="">Select product</option>
                      {products.map((product) => (
                        <option
                          key={product.id || product._id}
                          value={product.id || product._id}
                        >
                          {product.name}{" "}
                          {product.barcode ? `· ${product.barcode}` : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <label className="form-group offers-field-wide">
                    <span className="form-label">Category *</span>
                    <select
                      className="form-select"
                      value={form.categoryId}
                      onChange={(e) =>
                        setForm({ ...form, categoryId: e.target.value })
                      }
                      required
                    >
                      <option value="">Select category</option>
                      {categories.map((category) => (
                        <option
                          key={category.id || category._id}
                          value={category.id || category._id}
                        >
                          {category.category}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {form.targetType === "product" && (
                  <div className="form-group offers-field-wide">
                    <EligibleBatchDropdown
                      key={form.productId}
                      batches={productBatches}
                      value={form.batchIds}
                      onChange={(batchIds) => setForm({ ...form, batchIds })}
                      disabled={!form.productId || loadingProductBatches}
                      loading={loadingProductBatches}
                    />
                    <small>
                      Leave empty for any batch. When selected, every batch in the sale allocation must be eligible.
                    </small>
                  </div>
                )}
                {hasQuantityThreshold && (
                  <label className="form-group">
                    <span className="form-label">
                      {isGiftOffer
                        ? "Paid quantity to qualify *"
                        : "Paid quantity threshold *"}
                    </span>
                    <input
                      className="form-input"
                      type="number"
                      min="0.001"
                      step="0.001"
                      value={form.buyQuantity}
                      onChange={(e) =>
                        setForm({ ...form, buyQuantity: e.target.value })
                      }
                      required
                    />
                  </label>
                )}
                {isQuantityOffer && (
                  <>
                    <label className="form-group">
                      <span className="form-label">Free quantity *</span>
                      <input
                        className="form-input"
                        type="number"
                        min="0.001"
                        step="0.001"
                        value={form.freeQuantity}
                        onChange={(e) =>
                          setForm({ ...form, freeQuantity: e.target.value })
                        }
                        required
                      />
                    </label>
                  </>
                )}
                {isGiftOffer && (
                  <label className="form-group">
                    <span className="form-label">Gift quantity *</span>
                    <input
                      className="form-input"
                      type="number"
                      min="0.001"
                      step="0.001"
                      value={form.freeQuantity}
                      onChange={(e) =>
                        setForm({ ...form, freeQuantity: e.target.value })
                      }
                      required
                    />
                  </label>
                )}
                {supportsGiftProduct && (
                  <label className="form-group offers-field-wide">
                    <span className="form-label">
                      {isGiftOffer ? "Gift product *" : "Gift product"}{" "}
                      {!isGiftOffer && (
                        <small>(blank means the qualifying product)</small>
                      )}
                    </span>
                    <select
                      className="form-select"
                      value={form.giftProductId}
                      onChange={(e) =>
                        setForm({ ...form, giftProductId: e.target.value })
                      }
                      required={isGiftOffer}
                    >
                      <option value="">
                        {isGiftOffer ? "Select gift product" : "Same product"}
                      </option>
                      {products.map((product) => (
                        <option
                          key={product.id || product._id}
                          value={product.id || product._id}
                        >
                          {product.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {isDiscountOffer && (
                  <label className="form-group">
                    <span className="form-label">Discount % *</span>
                    <input
                      className="form-input"
                      type="number"
                      min="0.01"
                      max="100"
                      step="0.01"
                      value={form.discountPercentage}
                      onChange={(e) =>
                        setForm({ ...form, discountPercentage: e.target.value })
                      }
                      required
                    />
                  </label>
                )}
                {isFlatOffer && (
                  <label className="form-group">
                    <span className="form-label">Discount amount *</span>
                    <input
                      className="form-input"
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={form.discountAmount}
                      onChange={(e) =>
                        setForm({ ...form, discountAmount: e.target.value })
                      }
                      required
                    />
                  </label>
                )}
                {isSpecialPrice && (
                  <label className="form-group">
                    <span className="form-label">Special price *</span>
                    <input
                      className="form-input"
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.specialPrice}
                      onChange={(e) =>
                        setForm({ ...form, specialPrice: e.target.value })
                      }
                      required
                    />
                  </label>
                )}
                <label className="form-group">
                  <span className="form-label">Eligible bill type</span>
                  <select
                    className="form-select"
                    value={form.eligibleBillType}
                    onChange={(e) =>
                      setForm({ ...form, eligibleBillType: e.target.value })
                    }
                  >
                    <option value="BOTH">Both</option>
                    <option value="B2C">B2C</option>
                    <option value="B2B">B2B</option>
                  </select>
                </label>
                <label className="form-group">
                  <span className="form-label">Priority</span>
                  <input
                    className="form-input"
                    type="number"
                    min="0"
                    step="1"
                    value={form.priority}
                    onChange={(e) =>
                      setForm({ ...form, priority: e.target.value })
                    }
                  />
                </label>
                <label className="form-group">
                  <span className="form-label">Start date</span>
                  <DateInput
                    className="form-input"
                    value={form.startDate}
                    onChange={(e) =>
                      setForm({ ...form, startDate: e.target.value })
                    }
                  />
                </label>
                <label className="form-group">
                  <span className="form-label">End date</span>
                  <DateInput
                    className="form-input"
                    value={form.endDate}
                    onChange={(e) =>
                      setForm({ ...form, endDate: e.target.value })
                    }
                  />
                </label>
                <label className="offers-active-toggle">
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(e) =>
                      setForm({ ...form, isActive: e.target.checked })
                    }
                  />{" "}
                  Active immediately
                </label>
              </div>
              <footer className="offers-modal-footer">
                <Button
                  variant="secondary"
                  type="button"
                  onClick={() => setFormOpen(false)}
                  disabled={saving}
                >
                  Cancel
                </Button>
                <Button variant="primary" type="submit" loading={saving}>
                  {form.id ? "Save changes" : "Create offer"}
                </Button>
              </footer>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}
