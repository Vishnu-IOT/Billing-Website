/* ===== PRODUCT TABLE (Adjust Items) ===== */
import React, { useState, useMemo } from "react";
import useAppStore from "../../store/appStore";
import useInventoryStore from "../../store/inventoryStore";
import { Button, ToastContainer, Pagination, Modal } from "../../components/ui";
import { useToast } from "../../hooks/useToast";
import { useDebounce } from "../../hooks/useDebounce";
import { usePagination } from "../../hooks/usePagination";
import ProductBatchTable from "../../components/shared/ProductBatchTable";
import BarcodeLabelPrint from "../../components/shared/BarcodeLabelPrint";
import { FiPrinter, FiLayers } from "react-icons/fi";
import { updateProductsBulkAPI } from "../../api";
import { getProductBaseUnit } from "../../utils/quantityUnits";
import { matchesProductSearch } from "../../utils/productSearch";

export default function ProductTable() {
  const { products, categories, brands, companies, refreshProducts } = useAppStore();
  const { bulkUpdateStock } = useInventoryStore();
  const toast = useToast();

  const [saving, setSaving] = useState(false);
  const [edits, setEdits] = useState({}); // { id: { field: value } }
  const [search, setSearch] = useState("");
  const [batchProduct, setBatchProduct] = useState(null);
  const [barcodeProducts, setBarcodeProducts] = useState([]);
  const [barcodePrintCopies, setBarcodePrintCopies] = useState(1);
  const [selectedBarcodeProductIds, setSelectedBarcodeProductIds] = useState([]);

  const debouncedSearch = useDebounce(search, 250);
  const brandNamesById = useMemo(
    () =>
      new Map(
        (brands || []).map((brand) => [
          String(brand.id || brand._id),
          brand.name || brand.brand || "",
        ]),
      ),
    [brands],
  );
  const categoryNamesById = useMemo(
    () =>
      new Map(
        (categories || []).map((category) => [
          String(category.id || category._id),
          category.category || category.name || "",
        ]),
      ),
    [categories],
  );

  const filteredProducts = useMemo(() => {
    return (products || []).filter((product) =>
      matchesProductSearch(product, debouncedSearch, [
        brandNamesById.get(String(product.brandId)),
        categoryNamesById.get(String(product.categoryId)),
      ]),
    );
  }, [products, debouncedSearch, brandNamesById, categoryNamesById]);

  const { page, totalPages, paginated, from, to, total, goToPage } =
    usePagination(filteredProducts, 10);
  const selectedBarcodeProducts = useMemo(() => {
    const selectedIds = new Set(selectedBarcodeProductIds);
    return (products || []).filter((product) =>
      selectedIds.has(String(product.id || product._id)),
    );
  }, [products, selectedBarcodeProductIds]);
  const pageProductIds = paginated.map((product) =>
    String(product.id || product._id),
  );
  const allPageProductsSelected =
    pageProductIds.length > 0 &&
    pageProductIds.every((id) => selectedBarcodeProductIds.includes(id));
  const companyRecord = Array.isArray(companies) ? companies[0] : companies;
  const storeName =
    companyRecord?.display_name ||
    companyRecord?.legal_name ||
    companyRecord?.companyName ||
    companyRecord?.name ||
    '';

  function openBarcodePrint(items, copies = 1) {
    setBarcodeProducts(items);
    setBarcodePrintCopies(copies);
  }

  function toggleBarcodeProduct(id, selected) {
    setSelectedBarcodeProductIds((current) =>
      selected
        ? current.includes(id)
          ? current
          : [...current, id]
        : current.filter((selectedId) => selectedId !== id),
    );
  }

  function togglePageBarcodeProducts(selected) {
    setSelectedBarcodeProductIds((current) => {
      const pageIds = new Set(pageProductIds);
      return selected
        ? [...new Set([...current, ...pageProductIds])]
        : current.filter((id) => !pageIds.has(id));
    });
  }

  function handleEdit(id, field, value) {
    setEdits((prev) => ({
      ...prev,
      [id]: { ...(prev[id] || {}), [field]: value },
    }));
  }

  async function handleSave() {
    const keys = Object.keys(edits);
    if (keys.length === 0) {
      toast.warning("No changes to save");
      return;
    }

    setSaving(true);
    try {
      const payload = keys.map((id) => ({ id, ...edits[id] }));
      await updateProductsBulkAPI(payload);
      toast.success("Inventory updated successfully");
      setEdits({});
      await refreshProducts();
    } catch {
      toast.error("Failed to update inventory");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      style={{ display: "flex", flexDirection: "column", gap: "var(--sp-4)" }}
    >
      <ToastContainer toasts={toast.toasts} />

      {/* Batch & Expiry Modal */}
      <Modal
        open={!!batchProduct}
        onClose={() => setBatchProduct(null)}
        title={`Batch & Expiry Management`}
      >
        {batchProduct && (
          <ProductBatchTable
            productId={batchProduct.id || batchProduct._id}
            productName={batchProduct.name}
            unit={getProductBaseUnit(batchProduct)}
          />
        )}
      </Modal>

      {/* Barcode Printing Modal */}
      <Modal
        open={barcodeProducts.length > 0}
        onClose={() => setBarcodeProducts([])}
        title="Print Barcode Labels"
        size="xlg"
      >
        {barcodeProducts.length > 0 && (
          <BarcodeLabelPrint
            products={barcodeProducts}
            quantity={barcodePrintCopies}
            companyName={storeName}
            onClose={() => setBarcodeProducts([])}
            onBarcodeSaved={refreshProducts}
          />
        )}
      </Modal>

      <div className="page-header">
        <div className="page-header__left">
          <h1>Adjust Items & Batches</h1>
          <p className="page-header__sub">
            Bulk edit pricing, stock levels, batches, and barcode labels
          </p>
        </div>
        <div
          className="page-header__actions"
          style={{ display: "flex", gap: 8 }}
        >
          <Button variant="secondary" onClick={() => setEdits({})}>
            Discard Changes
          </Button>
          <Button variant="primary" loading={saving} onClick={handleSave}>
            Save Changes
          </Button>
        </div>
      </div>

      <div className="bills-toolbar">
        <input
          className="form-input bills-search"
          placeholder="Search items by name, HSN, barcode…"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            goToPage(1);
          }}
          style={{ maxWidth: 360 }}
        />
        <Button
          variant="secondary"
          icon={<FiPrinter />}
          disabled={selectedBarcodeProducts.length === 0}
          onClick={() => openBarcodePrint(selectedBarcodeProducts)}
          title="Print labels for selected products"
        >
          Print Selected ({selectedBarcodeProducts.length})
        </Button>
      </div>

      <div className="table-wrapper">
        {/* Desktop */}
        <div className="table-desktop-only">
          <table className="data-table">
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    aria-label="Select all products on this page for barcode labels"
                    checked={allPageProductsSelected}
                    onChange={(event) =>
                      togglePageBarcodeProducts(event.target.checked)
                    }
                  />
                </th>
                <th>#</th>
                <th>Product Name</th>
                <th>HSN Code</th>
                <th className="text-right">MRP</th>
                <th className="text-right">Sales Price</th>
                <th className="text-right">Stock Qty</th>
                <th className="text-center">Actions</th>
              </tr>
            </thead>
            <tbody>
              {paginated.length > 0 ? (
                paginated.map((p, i) => {
                  const id = String(p.id || p._id);
                  const e = edits[id] || {};
                  const hasEdits = Object.keys(e).length > 0;

                  return (
                    <tr
                      key={id}
                      style={{
                        background: hasEdits
                          ? "var(--warning-light)"
                          : undefined,
                      }}
                    >
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Select ${p.name} for barcode labels`}
                          checked={selectedBarcodeProductIds.includes(id)}
                          onChange={(event) =>
                            toggleBarcodeProduct(id, event.target.checked)
                          }
                        />
                      </td>
                      <td
                        style={{
                          color: "var(--text-muted)",
                          fontSize: "var(--fs-xs)",
                        }}
                      >
                        {from + i}
                      </td>
                      <td style={{ fontWeight: 600 }}>{p.name}</td>
                      <td>
                        <input
                          className="form-input"
                          style={{ height: 32, minWidth: 100 }}
                          value={e.HSNCode ?? p.HSNCode ?? ""}
                          onChange={(ev) =>
                            handleEdit(id, "HSNCode", ev.target.value)
                          }
                          readOnly
                        />
                      </td>
                      <td>
                        <input
                          className="form-input"
                          style={{
                            height: 32,
                            minWidth: 90,
                            textAlign: "right",
                          }}
                          type="number"
                          value={e.MRP ?? p.MRP ?? ""}
                          onChange={(ev) =>
                            handleEdit(id, "MRP", ev.target.value)
                          }
                          readOnly
                        />
                      </td>
                      <td>
                        <input
                          className="form-input"
                          style={{
                            height: 32,
                            minWidth: 90,
                            textAlign: "right",
                          }}
                          type="number"
                          value={e.salesPrice ?? p.salesPrice ?? ""}
                          onChange={(ev) =>
                            handleEdit(id, "salesPrice", ev.target.value)
                          }
                        />
                      </td>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                          <input
                            className="form-input"
                            style={{
                              height: 32,
                              minWidth: 70,
                              textAlign: "right",
                            }}
                            type="number"
                            step={p.unitType === "WEIGHT" ? "0.001" : "1"}
                            value={e.stockQuantity ?? p.stockQuantity ?? ""}
                            onChange={(ev) =>
                              handleEdit(id, "stockQuantity", ev.target.value)
                            }
                          />
                          <span>{getProductBaseUnit(p)}</span>
                        </div>
                        {Number(e.stockQuantity ?? p.stockQuantity ?? 0) >
                          Number(p.stockQuantity || 0) && (
                          <input
                            className="form-input"
                            style={{ height: 30, minWidth: 140, marginTop: 5 }}
                            type="number"
                            min="0"
                            step="0.0001"
                            aria-label={`Acquisition cost for additional unbatched ${p.name} stock`}
                            placeholder="Added stock cost / unit"
                            value={e.unbatchedAcquisitionCost ?? ""}
                            onChange={(ev) =>
                              handleEdit(
                                id,
                                "unbatchedAcquisitionCost",
                                ev.target.value,
                              )
                            }
                          />
                        )}
                      </td>
                      <td className="text-center">
                        <div
                          style={{
                            display: "flex",
                            gap: 6,
                            justifyContent: "center",
                          }}
                        >
                          <Button
                            variant="secondary"
                            size="sm"
                            icon={<FiLayers />}
                            onClick={() => setBatchProduct(p)}
                            title="Batches & Expiry"
                          >
                            Batches
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            icon={<FiPrinter />}
                            onClick={() => openBarcodePrint([p], 12)}
                            title="Print Barcode Labels"
                          >
                            Barcode
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td
                    colSpan="8"
                    style={{
                      textAlign: "center",
                      padding: "40px 20px",
                      color: "var(--text-muted)",
                    }}
                  >
                    No products found for your search
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards */}
        <div
          className="bill-cards-list"
          style={{ padding: "var(--sp-4)", display: "none" }}
          id="mobile-bills"
        >
          {paginated.map((p) => {
            const id = String(p.id || p._id);
            const e = edits[id] || {};
            const hasEdits = Object.keys(e).length > 0;

            return (
              <div
                key={id}
                className="bill-card-mobile"
                style={{
                  background: hasEdits ? "var(--warning-light)" : undefined,
                }}
              >
                <div className="bill-card-mobile__row">
                  <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <input
                      type="checkbox"
                      aria-label={`Select ${p.name} for barcode labels`}
                      checked={selectedBarcodeProductIds.includes(id)}
                      onChange={(event) =>
                        toggleBarcodeProduct(id, event.target.checked)
                      }
                    />
                    <span style={{ fontWeight: 700 }}>{p.name}</span>
                  </label>
                  <span
                    style={{
                      fontFamily: "monospace",
                      fontSize: "var(--fs-xs)",
                      color: "var(--text-muted)",
                    }}
                  >
                    HSN: {p.HSNCode || "—"}
                  </span>
                </div>
                <div className="bill-card-mobile__row">
                  <span className="bill-card-mobile__label">
                    MRP: ₹{e.MRP ?? p.MRP ?? "—"}
                  </span>
                  <span style={{ fontWeight: 700 }}>
                    Sale: ₹{e.salesPrice ?? p.salesPrice ?? "—"}
                  </span>
                </div>
                <div className="bill-card-mobile__row">
                  <span className="bill-card-mobile__label">
                    Stock: {e.stockQuantity ?? p.stockQuantity ?? 0}{" "}
                    {getProductBaseUnit(p)}
                  </span>
                  <div style={{ display: "flex", gap: 6 }}>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<FiLayers />}
                      onClick={() => setBatchProduct(p)}
                    >
                      Batches
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<FiPrinter />}
                      onClick={() => openBarcodePrint([p], 12)}
                    >
                      Barcode
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <Pagination
        page={page}
        totalPages={totalPages}
        from={from}
        to={to}
        total={total}
        onPageChange={goToPage}
      />
    </div>
  );
}
