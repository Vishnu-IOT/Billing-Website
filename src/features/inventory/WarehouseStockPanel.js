import React, { useEffect, useMemo, useState } from "react";
import useInventoryStore from "../../store/inventoryStore";
import { useToast } from "../../hooks/useToast";
import { ToastContainer } from "../../components/ui";
import { formatQuantity } from "../../utils/quantityUnits";
import InventoryTableToolbar, { inventoryFilterControlStyle } from "./InventoryTableToolbar";

const pageSize = 25;

const initialFormForCase = (reconciliationCase) => {
  const items = reconciliationCase.items || [];
  const batchAssignments = items.map((item) => ({
    productBatchId: Number(item.productBatchId),
    quantity: Number(item.ProductBatch?.availableQuantity ?? item.legacyAvailableQuantity ?? 0),
  }));
  const batchQuantity = batchAssignments.reduce(
    (total, assignment) => total + Number(assignment.quantity || 0),
    0,
  );
  const productStock = Number(reconciliationCase.Product?.stockQuantity || 0);

  return {
    warehouseId: "",
    batchAssignments,
    unbatchedQuantity: Math.max(0, productStock - batchQuantity),
    resolutionNotes: "",
  };
};

export default function WarehouseStockPanel() {
  const { toasts, error: showError, success: showSuccess } = useToast();
  const warehouses = useInventoryStore((state) => state.warehouses);
  const status = useInventoryStore((state) => state.warehouseInventoryStatus);
  const cases = useInventoryStore((state) => state.inventoryReconciliationCases);
  const pagination = useInventoryStore((state) => state.inventoryReconciliationPagination);
  const balances = useInventoryStore((state) => state.warehouseStockBalances);
  const loading = useInventoryStore((state) => state.loadingWarehouseInventory);
  const loadingCases = useInventoryStore((state) => state.loadingReconciliation);
  const loadStatus = useInventoryStore((state) => state.loadWarehouseInventoryStatus);
  const loadCases = useInventoryStore((state) => state.loadInventoryReconciliation);
  const loadBalances = useInventoryStore((state) => state.loadWarehouseStockBalances);
  const approveCase = useInventoryStore((state) => state.approveInventoryReconciliation);
  const updateSettings = useInventoryStore((state) => state.updateWarehouseInventorySettings);

  const [selectedCaseId, setSelectedCaseId] = useState(null);
  const [form, setForm] = useState(null);
  const [page, setPage] = useState(1);
  const [reconciliationSearch, setReconciliationSearch] = useState("");
  const [balanceSearch, setBalanceSearch] = useState("");
  const [balanceWarehouseId, setBalanceWarehouseId] = useState("");
  const [saving, setSaving] = useState(false);
  const [showBalances, setShowBalances] = useState(false);

  const activeWarehouses = useMemo(
    () => warehouses.filter((warehouse) => warehouse.isActive),
    [warehouses],
  );
  const selectedCase = cases.find((entry) => Number(entry.id) === Number(selectedCaseId));
  const pageCount = Math.max(1, Math.ceil(Number(pagination.total || 0) / pageSize));
  const visibleBalances = useMemo(() => {
    const query = balanceSearch.trim().toLowerCase();
    return balances.filter((balance) => {
      if (balanceWarehouseId && String(balance.warehouseId) !== balanceWarehouseId) return false;
      if (!query) return true;
      return [
        balance.Product?.name,
        balance.Product?.sku,
        balance.Warehouse?.name,
        balance.ProductBatch?.batchNumber,
        balance.stockKey,
      ].some((value) => String(value || "").toLowerCase().includes(query));
    });
  }, [balances, balanceSearch, balanceWarehouseId]);

  useEffect(() => {
    loadStatus().catch((error) => {
      showError(typeof error === "string" ? error : "Could not load warehouse inventory status");
    });
  }, [loadStatus, showError]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadCases({
        page,
        pageSize,
        search: reconciliationSearch.trim() || undefined,
      }).catch((error) => {
        showError(typeof error === "string" ? error : "Could not load reconciliation cases");
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [loadCases, page, reconciliationSearch, showError]);

  useEffect(() => {
    if (showBalances && status?.warehouseStockEnabled) {
      loadBalances({ limit: 2000 }).catch((error) => {
        showError(typeof error === "string" ? error : "Could not load warehouse stock balances");
      });
    }
  }, [loadBalances, showBalances, status?.warehouseStockEnabled, showError]);

  useEffect(() => {
    if (!selectedCaseId) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === "Escape" && !saving) {
        setSelectedCaseId(null);
        setForm(null);
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [selectedCaseId, saving]);

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  const startReconciliation = (entry) => {
    setSelectedCaseId(entry.id);
    setForm(initialFormForCase(entry));
  };

  const updateBatchQuantity = (batchId, value) => {
    setForm((current) => ({
      ...current,
      batchAssignments: current.batchAssignments.map((assignment) =>
        assignment.productBatchId === Number(batchId)
          ? { ...assignment, quantity: value }
          : assignment,
      ),
    }));
  };

  const handleApprove = async (event) => {
    event.preventDefault();
    if (!selectedCase || !form?.warehouseId) {
      showError("Choose a destination warehouse before reconciling stock");
      return;
    }

    setSaving(true);
    try {
      await approveCase(selectedCase.id, {
        warehouseId: Number(form.warehouseId),
        batchAssignments: form.batchAssignments.map((assignment) => ({
          productBatchId: assignment.productBatchId,
          quantity: Number(assignment.quantity),
        })),
        unbatchedQuantity: Number(form.unbatchedQuantity),
        resolutionNotes: form.resolutionNotes,
      });
      setSelectedCaseId(null);
      setForm(null);
      await Promise.all([
        loadCases({
          page,
          pageSize,
          search: reconciliationSearch.trim() || undefined,
        }),
        loadStatus(),
        loadBalances({ limit: 2000 }),
      ]);
      showSuccess("Legacy stock reconciled and recorded");
    } catch (error) {
      showError(typeof error === "string" ? error : "Could not reconcile this product");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleWarehouseStock = async () => {
    const enabled = !status?.warehouseStockEnabled;
    try {
      await updateSettings({ enabled });
      showSuccess(enabled ? "Warehouse stock enabled" : "Warehouse stock disabled");
    } catch (error) {
      showError(typeof error === "string" ? error : "Could not update warehouse stock settings");
    }
  };

  return (
    <div style={{ display: "grid", gap: 20 }}>
      <ToastContainer toasts={toasts} />
      <section
        style={{
          background: "#fff",
          border: "1px solid #e2e8f0",
          borderRadius: 14,
          padding: 20,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", gap: 16, alignItems: "center" }}>
          <div>
            <h2 style={{ margin: 0, color: "#0f172a", fontSize: 18 }}>Warehouse stock readiness</h2>
            <p style={{ margin: "6px 0 0", color: "#64748b", fontSize: 13 }}>
              Existing stock remains on the legacy flow until each product is explicitly reconciled.
            </p>
          </div>
          <button
            type="button"
            onClick={handleToggleWarehouseStock}
            disabled={
              !status ||
              loading ||
              (Boolean(!status.warehouseStockEnabled) && Number(status.pendingReconciliationCount) > 0) ||
              activeWarehouses.length === 0
            }
            style={{
              border: 0,
              borderRadius: 8,
              padding: "10px 14px",
              color: "#fff",
              background: status?.warehouseStockEnabled ? "#b91c1c" : "#15803d",
              fontWeight: 700,
              cursor: "pointer",
              opacity: !status || loading || activeWarehouses.length === 0 ? 0.55 : 1,
            }}
          >
            {status?.warehouseStockEnabled ? "Disable warehouse stock" : "Enable warehouse stock"}
          </button>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 16 }}>
          <StatusBadge label="Feature" value={status?.warehouseStockEnabled ? "Enabled" : "Disabled"} />
          <StatusBadge label="Pending reconciliation" value={status?.pendingReconciliationCount ?? "Loading"} />
          <StatusBadge label="Active warehouses" value={status?.activeWarehouseCount ?? "Loading"} />
        </div>
        {status?.warehouseStockEnabled && (
          <button
            type="button"
            onClick={() => setShowBalances((value) => !value)}
            style={{ marginTop: 14, padding: "8px 12px", borderRadius: 7, border: "1px solid #cbd5e1", background: "#f8fafc", cursor: "pointer" }}
          >
            {showBalances ? "Hide warehouse balances" : "View warehouse balances"}
          </button>
        )}
        {Number(status?.pendingReconciliationCount) > 0 && (
          <p style={{ margin: "14px 0 0", color: "#92400e", fontSize: 13 }}>
            Reconcile the pending legacy stock before enabling warehouse inventory.
          </p>
        )}
      </section>

      {showBalances && status?.warehouseStockEnabled && (
        <section style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 14, padding: 20 }}>
          <h2 style={{ margin: "0 0 12px", color: "#0f172a", fontSize: 18 }}>Warehouse balances</h2>
          <InventoryTableToolbar
            search={balanceSearch}
            onSearchChange={setBalanceSearch}
            searchPlaceholder="Search product, batch, or warehouse"
            resultCount={visibleBalances.length}
            totalCount={balances.length}
            onReset={() => {
              setBalanceSearch("");
              setBalanceWarehouseId("");
            }}
          >
            <select
              value={balanceWarehouseId}
              onChange={(event) => setBalanceWarehouseId(event.target.value)}
              aria-label="Filter balances by warehouse"
              style={{ ...inventoryFilterControlStyle, flex: "0 1 200px" }}
            >
              <option value="">All warehouses</option>
              {activeWarehouses.map((warehouse) => (
                <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>
              ))}
            </select>
          </InventoryTableToolbar>
          {visibleBalances.length === 0 ? (
            <p style={{ color: "#64748b" }}>No warehouse balances are recorded yet.</p>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead>
                  <tr>{["Warehouse", "Product", "Batch", "Available", "Reserved", "Damaged", "Expired"].map((heading) => (
                    <th key={heading} style={{ textAlign: "left", padding: 9, borderBottom: "1px solid #e2e8f0", color: "#475569" }}>{heading}</th>
                  ))}</tr>
                </thead>
                <tbody>
                  {visibleBalances.map((balance) => (
                    <tr key={balance.id}>
                      <td style={cellStyle}>{balance.Warehouse?.name || "—"}</td>
                      <td style={cellStyle}>{balance.Product?.name || `Product ${balance.productId}`}</td>
                      <td style={cellStyle}>{balance.ProductBatch?.batchNumber || (balance.stockKey === "UNBATCHED" ? "Unbatched" : "—")}</td>
                      <td style={cellStyle}>{formatStockQuantity(balance.availableQuantity, balance.quantityUnit)}</td>
                      <td style={cellStyle}>{formatStockQuantity(balance.reservedQuantity, balance.quantityUnit)}</td>
                      <td style={cellStyle}>{formatStockQuantity(balance.damagedQuantity, balance.quantityUnit)}</td>
                      <td style={cellStyle}>{formatStockQuantity(balance.expiredQuantity, balance.quantityUnit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <section style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 14, padding: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 14 }}>
          <div>
            <h2 style={{ margin: 0, color: "#0f172a", fontSize: 18 }}>Legacy stock reconciliation</h2>
            <p style={{ margin: "5px 0 0", color: "#64748b", fontSize: 13 }}>
              Choose a warehouse and confirm current batch and unbatched quantities for each product.
            </p>
          </div>
          <button
            type="button"
            onClick={() => Promise.all([
              loadStatus(),
              loadCases({ page, pageSize, search: reconciliationSearch.trim() || undefined }),
            ]).catch((error) => showError(typeof error === "string" ? error : "Could not refresh inventory data"))}
            style={{ padding: "8px 12px", border: "1px solid #cbd5e1", borderRadius: 7, background: "#fff", cursor: "pointer" }}
          >
            Refresh
          </button>
        </div>

        <InventoryTableToolbar
          search={reconciliationSearch}
          onSearchChange={(value) => {
            setReconciliationSearch(value);
            setPage(1);
          }}
          searchPlaceholder="Search product name or SKU"
          resultCount={cases.length}
          totalCount={pagination.total}
          onReset={() => {
            setReconciliationSearch("");
            setPage(1);
          }}
        />

        {loadingCases ? (
          <p style={{ color: "#64748b" }}>Loading reconciliation cases...</p>
        ) : cases.length === 0 ? (
          <p style={{ color: "#15803d" }}>No pending legacy stock cases.</p>
        ) : (
          <>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead>
                  <tr>{["Product", "Legacy product stock", "Legacy batch stock", "Unbatched", "Batch excess", "Action"].map((heading) => (
                    <th key={heading} style={{ textAlign: "left", padding: 9, borderBottom: "1px solid #e2e8f0", color: "#475569" }}>{heading}</th>
                  ))}</tr>
                </thead>
                <tbody>
                  {cases.map((entry) => (
                    <tr key={entry.id}>
                      <td style={cellStyle}>{entry.Product?.name || `Product ${entry.productId}`}</td>
                      <td style={cellStyle}>{formatStockQuantity(entry.legacyAggregateQuantity, entry.Product?.baseUnit || "PCS")}</td>
                      <td style={cellStyle}>{formatStockQuantity(entry.legacyBatchQuantity, entry.Product?.baseUnit || "PCS")}</td>
                      <td style={cellStyle}>{formatStockQuantity(entry.legacyUnbatchedQuantity, entry.Product?.baseUnit || "PCS")}</td>
                      <td style={cellStyle}>{formatStockQuantity(entry.legacyBatchExcessQuantity, entry.Product?.baseUnit || "PCS")}</td>
                      <td style={cellStyle}>
                        <button type="button" onClick={() => startReconciliation(entry)} style={smallButtonStyle}>
                          {Number(selectedCaseId) === Number(entry.id) ? "Editing" : "Reconcile"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {pageCount > 1 && (
              <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 10, marginTop: 12 }}>
                <button type="button" disabled={page <= 1 || loadingCases} onClick={() => setPage((value) => Math.max(1, value - 1))} style={smallButtonStyle}>Previous</button>
                <span style={{ color: "#64748b", fontSize: 12 }}>Page {page} of {pageCount}</span>
                <button type="button" disabled={page >= pageCount || loadingCases} onClick={() => setPage((value) => Math.min(pageCount, value + 1))} style={smallButtonStyle}>Next</button>
              </div>
            )}
          </>
        )}
      </section>

      {selectedCase && form && (
        <div
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving) {
              setSelectedCaseId(null);
              setForm(null);
            }
          }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 11000,
            display: "grid",
            placeItems: "center",
            padding: 16,
            background: "rgba(15, 23, 42, .62)",
            backdropFilter: "blur(4px)",
          }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="reconciliation-dialog-title"
            onSubmit={handleApprove}
            style={{
              display: "flex",
              flexDirection: "column",
              width: "min(760px, 100%)",
              maxHeight: "min(90vh, 900px)",
              overflow: "hidden",
              background: "#fff",
              border: "1px solid #dbeafe",
              borderRadius: 18,
              boxShadow: "0 28px 80px rgba(15, 23, 42, .3)",
            }}
          >
            <header style={{ display: "flex", justifyContent: "space-between", gap: 16, alignItems: "flex-start", padding: "20px 24px", borderBottom: "1px solid #e2e8f0" }}>
              <div>
                <h2 id="reconciliation-dialog-title" style={{ margin: 0, color: "#0f172a", fontSize: 19 }}>
                  Reconcile {selectedCase.Product?.name || `product ${selectedCase.productId}`}
                </h2>
                <p style={{ margin: "6px 0 0", color: "#64748b", fontSize: 13 }}>
                  Confirm the physical count and assign it to the correct warehouse.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close reconciliation form"
                disabled={saving}
                onClick={() => { setSelectedCaseId(null); setForm(null); }}
                style={{ ...smallButtonStyle, borderRadius: 999, width: 36, height: 36, padding: 0, fontSize: 18 }}
              >
                ×
              </button>
            </header>
            <div style={{ display: "grid", gap: 14, overflowY: "auto", padding: 24 }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 10 }}>
                <SummaryCell label="Legacy total" value={formatStockQuantity(selectedCase.legacyAggregateQuantity, selectedCase.Product?.baseUnit)} />
                <SummaryCell label="Legacy batch total" value={formatStockQuantity(selectedCase.legacyBatchQuantity, selectedCase.Product?.baseUnit)} />
                <SummaryCell label="Unbatched estimate" value={formatStockQuantity(selectedCase.legacyUnbatchedQuantity, selectedCase.Product?.baseUnit)} />
                <SummaryCell label="Batch excess" value={formatStockQuantity(selectedCase.legacyBatchExcessQuantity, selectedCase.Product?.baseUnit)} />
              </div>
              <label style={fieldStyle}>
                Destination warehouse
                <select required value={form.warehouseId} onChange={(event) => setForm((current) => ({ ...current, warehouseId: event.target.value }))} style={inputStyle}>
                  <option value="">Select warehouse</option>
                  {activeWarehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.name} ({warehouse.code})</option>)}
                </select>
              </label>
              {form.batchAssignments.map((assignment) => {
                const batch = selectedCase.items?.find((item) => Number(item.productBatchId) === assignment.productBatchId)?.ProductBatch;
                return (
                  <label key={assignment.productBatchId} style={fieldStyle}>
                    Batch {batch?.batchNumber || assignment.productBatchId} · current {formatStockQuantity(batch?.availableQuantity || 0, selectedCase.Product?.baseUnit)}
                    <input required min="0" step="0.001" type="number" value={assignment.quantity} onChange={(event) => updateBatchQuantity(assignment.productBatchId, event.target.value)} style={inputStyle} />
                  </label>
                );
              })}
              <label style={fieldStyle}>
                Confirmed unbatched stock
                <input required min="0" step="0.001" type="number" value={form.unbatchedQuantity} onChange={(event) => setForm((current) => ({ ...current, unbatchedQuantity: event.target.value }))} style={inputStyle} />
              </label>
              <label style={fieldStyle}>
                Reconciliation notes
                <textarea value={form.resolutionNotes} onChange={(event) => setForm((current) => ({ ...current, resolutionNotes: event.target.value }))} rows={3} placeholder="Required if correcting the recorded quantity" style={{ ...inputStyle, resize: "vertical" }} />
              </label>
            </div>
            <footer style={{ display: "flex", justifyContent: "flex-end", gap: 10, padding: "16px 24px", borderTop: "1px solid #e2e8f0", background: "#f8fafc" }}>
              <button type="button" disabled={saving} onClick={() => { setSelectedCaseId(null); setForm(null); }} style={smallButtonStyle}>Cancel</button>
              <button type="submit" disabled={saving} style={{ ...smallButtonStyle, border: 0, background: "#1d4ed8", color: "#fff", padding: "10px 16px", opacity: saving ? 0.65 : 1 }}>
                {saving ? "Saving reconciliation..." : "Confirm physical count"}
              </button>
            </footer>
          </form>
        </div>
      )}
    </div>
  );
}

function StatusBadge({ label, value }) {
  return (
    <span style={{ display: "inline-flex", gap: 6, alignItems: "center", padding: "7px 10px", borderRadius: 999, background: "#f1f5f9", color: "#334155", fontSize: 12 }}>
      <strong>{label}:</strong> {value}
    </span>
  );
}

function SummaryCell({ label, value }) {
  return (
    <div style={{ padding: 12, border: "1px solid #e2e8f0", borderRadius: 10, background: "#f8fafc" }}>
      <div style={{ color: "#64748b", fontSize: 11, fontWeight: 700, textTransform: "uppercase" }}>{label}</div>
      <strong style={{ display: "block", marginTop: 5, color: "#0f172a", fontSize: 14 }}>{value}</strong>
    </div>
  );
}

const cellStyle = { padding: 9, borderBottom: "1px solid #f1f5f9", color: "#334155", whiteSpace: "nowrap" };
const formatStockQuantity = (value, unit) => `${formatQuantity(value)} ${String(unit || "PCS").toLowerCase()}`;
const smallButtonStyle = { border: "1px solid #cbd5e1", borderRadius: 7, background: "#fff", padding: "7px 10px", cursor: "pointer", color: "#334155", fontWeight: 600 };
const fieldStyle = { display: "grid", gap: 6, maxWidth: 560, marginBottom: 12, color: "#334155", fontSize: 13, fontWeight: 600 };
const inputStyle = { padding: 9, border: "1px solid #cbd5e1", borderRadius: 7, fontSize: 14, width: "100%", boxSizing: "border-box" };
