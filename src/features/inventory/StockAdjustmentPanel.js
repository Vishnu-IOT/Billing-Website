import React, { useEffect, useMemo, useState } from "react";
import useAppStore from "../../store/appStore";
import useInventoryStore from "../../store/inventoryStore";
import { fetchProductBatchesAPI } from "../../api/products";
import { useToast } from "../../hooks/useToast";
import { ToastContainer } from "../../components/ui";
import { formatQuantity, getProductBaseUnit } from "../../utils/quantityUnits";
import InventoryTableToolbar, { inventoryFilterControlStyle } from "./InventoryTableToolbar";

const fieldStyle = {
  width: "100%",
  minWidth: 0,
  padding: "9px 11px",
  border: "1px solid #cbd5e1",
  borderRadius: 8,
  background: "#fff",
  color: "#0f172a",
};

const cellStyle = {
  padding: "10px 12px",
  textAlign: "left",
  borderBottom: "1px solid #e2e8f0",
  whiteSpace: "nowrap",
};

export default function StockAdjustmentPanel() {
  const products = useAppStore((state) => state.products);
  const warehouses = useInventoryStore((state) => state.warehouses);
  const adjustments = useInventoryStore((state) => state.stockAdjustments);
  const status = useInventoryStore((state) => state.warehouseInventoryStatus);
  const loadAdjustments = useInventoryStore((state) => state.loadStockAdjustments);
  const loadStatus = useInventoryStore((state) => state.loadWarehouseInventoryStatus);
  const createAdjustment = useInventoryStore((state) => state.createStockAdjustment);
  const { toasts, error: showError, success: showSuccess } = useToast();
  const [batches, setBatches] = useState([]);
  const [loadingBatches, setLoadingBatches] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tableFilters, setTableFilters] = useState({
    search: "",
    warehouseId: "",
    adjustmentType: "",
  });
  const [form, setForm] = useState({
    warehouseId: "",
    productId: "",
    productBatchId: "",
    adjustmentType: "ADD",
    quantity: "",
    correctionDirection: "ADD",
    reason: "",
  });

  const selectedProduct = products.find(
    (product) => String(product.id) === String(form.productId),
  );
  const quantityUnit = selectedProduct ? getProductBaseUnit(selectedProduct) : "PCS";
  const activeWarehouses = useMemo(
    () => warehouses.filter((warehouse) => warehouse.isActive),
    [warehouses],
  );
  const filteredAdjustments = useMemo(() => {
    const query = tableFilters.search.trim().toLowerCase();
    return adjustments.filter((adjustment) => {
      if (tableFilters.warehouseId && String(adjustment.warehouseId) !== tableFilters.warehouseId) return false;
      if (tableFilters.adjustmentType && adjustment.adjustmentType !== tableFilters.adjustmentType) return false;
      if (!query) return true;
      return [
        adjustment.Product?.name,
        adjustment.Product?.sku,
        adjustment.Warehouse?.name,
        adjustment.batch?.batchNumber,
        adjustment.adjustmentType,
        adjustment.reason,
      ].some((value) => String(value || "").toLowerCase().includes(query));
    });
  }, [adjustments, tableFilters]);

  useEffect(() => {
    Promise.all([loadAdjustments({ limit: 2000 }), loadStatus()]).catch((error) => {
      showError(typeof error === "string" ? error : "Could not load warehouse adjustment data");
    });
  }, [loadAdjustments, loadStatus, showError]);

  useEffect(() => {
    if (!form.productId) {
      setBatches([]);
      return undefined;
    }
    let cancelled = false;
    setLoadingBatches(true);
    fetchProductBatchesAPI(form.productId)
      .then((result) => {
        if (!cancelled) setBatches(Array.isArray(result) ? result : []);
      })
      .catch((error) => {
        if (!cancelled) {
          setBatches([]);
          showError(error.message || "Could not load product batches");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingBatches(false);
      });
    return () => {
      cancelled = true;
    };
  }, [form.productId, showError]);

  const updateForm = (field, value) =>
    setForm((current) => ({ ...current, [field]: value }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    const quantity = Number(form.quantity);
    if (
      !form.warehouseId ||
      !form.productId ||
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      !form.reason.trim()
    ) {
      showError("Select a warehouse and product, enter a positive quantity, and provide a reason");
      return;
    }
    const increase =
      form.adjustmentType === "ADD" ||
      (form.adjustmentType === "CORRECTION" && form.correctionDirection === "ADD");
    const quantityDelta = increase ? quantity : -quantity;
    setSaving(true);
    try {
      await createAdjustment({
        warehouseId: Number(form.warehouseId),
        productId: Number(form.productId),
        productBatchId: form.productBatchId ? Number(form.productBatchId) : null,
        adjustmentType: form.adjustmentType,
        quantityDelta,
        reason: form.reason.trim(),
      });
      showSuccess("Stock adjustment saved");
      setForm((current) => ({
        ...current,
        productBatchId: "",
        quantity: "",
        reason: "",
      }));
    } catch (error) {
      showError(typeof error === "string" ? error : "Could not save stock adjustment");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <ToastContainer toasts={toasts} />
      {!status?.warehouseStockEnabled && (
        <div
          role="status"
          style={{
            padding: 14,
            border: "1px solid #fde68a",
            borderRadius: 10,
            background: "#fffbeb",
            color: "#92400e",
          }}
        >
          Warehouse adjustments require reconciled, enabled warehouse stock.
        </div>
      )}
      <form
        onSubmit={handleSubmit}
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
          alignItems: "end",
          gap: 14,
          padding: 18,
          border: "1px solid #e2e8f0",
          borderRadius: 14,
          background: "#fff",
        }}
      >
        <label style={{ display: "grid", gap: 6, color: "#334155", fontSize: 13 }}>
          Warehouse
          <select
            required
            value={form.warehouseId}
            onChange={(event) => updateForm("warehouseId", event.target.value)}
            style={fieldStyle}
          >
            <option value="">Select warehouse</option>
            {activeWarehouses.map((warehouse) => (
              <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>
            ))}
          </select>
        </label>
        <label style={{ display: "grid", gap: 6, color: "#334155", fontSize: 13 }}>
          Product
          <select
            required
            value={form.productId}
            onChange={(event) => {
              updateForm("productId", event.target.value);
              updateForm("productBatchId", "");
            }}
            style={fieldStyle}
          >
            <option value="">Select product</option>
            {products.map((product) => (
              <option key={product.id} value={product.id}>{product.name}</option>
            ))}
          </select>
        </label>
        <label style={{ display: "grid", gap: 6, color: "#334155", fontSize: 13 }}>
          Stock bucket
          <select
            value={form.productBatchId}
            onChange={(event) => updateForm("productBatchId", event.target.value)}
            disabled={!form.productId || loadingBatches}
            style={fieldStyle}
          >
            <option value="">Unbatched stock</option>
            {batches.map((batch) => (
              <option key={batch.id} value={batch.id}>
                {batch.batchNumber} · {formatQuantity(batch.availableQuantity)} available
              </option>
            ))}
          </select>
        </label>
        <label style={{ display: "grid", gap: 6, color: "#334155", fontSize: 13 }}>
          Adjustment
          <select
            value={form.adjustmentType}
            onChange={(event) => updateForm("adjustmentType", event.target.value)}
            style={fieldStyle}
          >
            <option value="ADD">Add stock</option>
            <option value="REMOVE">Remove stock</option>
            <option value="CORRECTION">Correct stock</option>
          </select>
        </label>
        {form.adjustmentType === "CORRECTION" && (
          <label style={{ display: "grid", gap: 6, color: "#334155", fontSize: 13 }}>
            Direction
            <select
              value={form.correctionDirection}
              onChange={(event) => updateForm("correctionDirection", event.target.value)}
              style={fieldStyle}
            >
              <option value="ADD">Increase</option>
              <option value="REMOVE">Decrease</option>
            </select>
          </label>
        )}
        <label style={{ display: "grid", gap: 6, color: "#334155", fontSize: 13 }}>
          Quantity ({quantityUnit})
          <input
            required
            type="number"
            min="0.001"
            step={quantityUnit === "KG" ? "0.001" : "1"}
            value={form.quantity}
            onChange={(event) => updateForm("quantity", event.target.value)}
            style={fieldStyle}
          />
        </label>
        <label style={{ display: "grid", gap: 6, color: "#334155", fontSize: 13 }}>
          Reason
          <input
            required
            maxLength={255}
            value={form.reason}
            onChange={(event) => updateForm("reason", event.target.value)}
            style={fieldStyle}
          />
        </label>
        <button
          type="submit"
          disabled={saving || !status?.warehouseStockEnabled || activeWarehouses.length === 0}
          style={{
            padding: "10px 14px",
            border: 0,
            borderRadius: 8,
            background: "#2563eb",
            color: "#fff",
            fontWeight: 700,
            cursor: saving ? "wait" : "pointer",
            opacity: saving || !status?.warehouseStockEnabled ? 0.55 : 1,
          }}
        >
          {saving ? "Saving…" : "Save adjustment"}
        </button>
      </form>

      <InventoryTableToolbar
        search={tableFilters.search}
        onSearchChange={(search) => setTableFilters((current) => ({ ...current, search }))}
        searchPlaceholder="Search product, batch, warehouse, or reason"
        resultCount={filteredAdjustments.length}
        totalCount={adjustments.length}
        onReset={() => setTableFilters({ search: "", warehouseId: "", adjustmentType: "" })}
      >
        <select
          value={tableFilters.warehouseId}
          onChange={(event) => setTableFilters((current) => ({ ...current, warehouseId: event.target.value }))}
          aria-label="Filter adjustments by warehouse"
          style={{ ...inventoryFilterControlStyle, flex: "0 1 190px" }}
        >
          <option value="">All warehouses</option>
          {warehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}
        </select>
        <select
          value={tableFilters.adjustmentType}
          onChange={(event) => setTableFilters((current) => ({ ...current, adjustmentType: event.target.value }))}
          aria-label="Filter adjustments by type"
          style={{ ...inventoryFilterControlStyle, flex: "0 1 170px" }}
        >
          <option value="">All adjustment types</option>
          {["ADD", "REMOVE", "CORRECTION"].map((type) => <option key={type} value={type}>{type}</option>)}
        </select>
      </InventoryTableToolbar>
      <section style={{ overflowX: "auto", border: "1px solid #e2e8f0", borderRadius: 14, background: "#fff" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead>
            <tr style={{ background: "#f8fafc", color: "#475569" }}>
              {["Date", "Warehouse", "Product", "Batch", "Type", "Quantity", "Reason"].map((heading) => (
                <th key={heading} style={cellStyle}>{heading}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filteredAdjustments.length === 0 ? (
              <tr><td colSpan={7} style={{ ...cellStyle, textAlign: "center", color: "#64748b" }}>No adjustments match these filters.</td></tr>
            ) : filteredAdjustments.map((adjustment) => (
              <tr key={adjustment.id}>
                <td style={cellStyle}>{String(adjustment.date || "").slice(0, 10)}</td>
                <td style={cellStyle}>{adjustment.Warehouse?.name || "—"}</td>
                <td style={cellStyle}>{adjustment.Product?.name || `Product ${adjustment.productId}`}</td>
                <td style={cellStyle}>{adjustment.batch?.batchNumber || "Unbatched"}</td>
                <td style={cellStyle}>{adjustment.adjustmentType}</td>
                <td style={cellStyle}>{formatQuantity(adjustment.quantity)} {adjustment.Product?.baseUnit || "PCS"}</td>
                <td style={cellStyle}>{adjustment.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
