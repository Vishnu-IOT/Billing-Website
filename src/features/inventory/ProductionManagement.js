import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  cancelProductionOrderAPI,
  completeProductionOrderAPI,
  createProductionOrderAPI,
  createProductionRecipeAPI,
  fetchProductionOrdersAPI,
  fetchProductionRecipesAPI,
  fetchWarehouseInventoryStatusAPI,
  fetchWarehouseStockBalancesAPI,
  startProductionOrderAPI,
} from "../../api/inventory";
import { refreshProductsAfterInventoryChange } from "../../store/refreshProductsAfterInventoryChange";
import { useToast } from "../../hooks/useToast";
import { ToastContainer } from "../../components/ui";
import useAuthStore from "../../store/authStore";
import { hasPermission } from "../../utils/permissions";
import InventoryTableToolbar, { inventoryFilterControlStyle } from "./InventoryTableToolbar";

const today = () => new Date().toISOString().slice(0, 10);
const emptyRecipe = () => ({
  name: "",
  finishedProductId: "",
  yieldQuantity: 1,
  items: [{ productId: "", quantityPerYield: 1, quantityUnit: "PCS" }],
  notes: "",
});

const panelStyle = {
  background: "#fff",
  border: "1px solid #e2e8f0",
  borderRadius: 14,
  padding: 20,
  marginBottom: 20,
};

const inputStyle = {
  border: "1px solid #cbd5e1",
  borderRadius: 8,
  padding: "9px 10px",
  minWidth: 0,
};

export default function ProductionManagement({ products, warehouses }) {
  const { toasts, error: showError, success: showSuccess } = useToast();
  const user = useAuthStore((state) => state.user);
  const canCreate = hasPermission(user, "inventory.production.create");
  const canStart = hasPermission(user, "inventory.production.start");
  const canComplete = hasPermission(user, "inventory.production.complete");
  const canCancel = hasPermission(user, "inventory.production.cancel");
  const [recipes, setRecipes] = useState([]);
  const [orders, setOrders] = useState([]);
  const [balances, setBalances] = useState([]);
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [recipeForm, setRecipeForm] = useState(emptyRecipe);
  const [orderForm, setOrderForm] = useState({
    recipeId: "",
    warehouseId: "",
    plannedQuantity: 1,
    inputs: [],
    notes: "",
  });
  const [completionOrder, setCompletionOrder] = useState(null);
  const [completionForm, setCompletionForm] = useState(null);
  const [recipeFilters, setRecipeFilters] = useState({ search: "", status: "" });
  const [orderFilters, setOrderFilters] = useState({
    search: "",
    status: "",
    warehouseId: "",
  });

  const activeWarehouses = useMemo(
    () => warehouses.filter((warehouse) => warehouse.isActive),
    [warehouses],
  );
  const filteredRecipes = useMemo(() => {
    const query = recipeFilters.search.trim().toLowerCase();
    return recipes.filter((recipe) => {
      if (recipeFilters.status && recipe.status !== recipeFilters.status) return false;
      if (!query) return true;
      return [
        recipe.name,
        recipe.finishedProduct?.name,
        recipe.finishedProduct?.sku,
      ].some((value) => String(value || "").toLowerCase().includes(query));
    });
  }, [recipes, recipeFilters]);
  const filteredOrders = useMemo(() => {
    const query = orderFilters.search.trim().toLowerCase();
    return orders.filter((order) => {
      if (orderFilters.status && order.status !== orderFilters.status) return false;
      if (orderFilters.warehouseId && String(order.warehouseId) !== orderFilters.warehouseId) return false;
      if (!query) return true;
      return [
        order.orderNumber,
        order.Product?.name,
        order.Warehouse?.name,
        order.status,
        order.notes,
      ].some((value) => String(value || "").toLowerCase().includes(query));
    });
  }, [orders, orderFilters]);
  const selectedRecipe = recipes.find(
    (recipe) => Number(recipe.id) === Number(orderForm.recipeId),
  );
  const expectedInputs = useMemo(() => {
    if (!selectedRecipe) return [];
    const outputQuantity = Number(orderForm.plannedQuantity);
    const yieldQuantity = Number(selectedRecipe.yieldQuantity);
    if (!(outputQuantity > 0) || !(yieldQuantity > 0)) return [];
    return (selectedRecipe.items || []).map((item) => ({
      productId: Number(item.productId),
      name: item.Product?.name || `Product #${item.productId}`,
      quantityUnit: item.quantityUnit,
      quantity: Math.round(
        (Number(item.quantityPerYield) * outputQuantity / yieldQuantity + Number.EPSILON) * 1000,
      ) / 1000,
    }));
  }, [selectedRecipe, orderForm.plannedQuantity]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [nextRecipes, nextOrders, nextStatus] = await Promise.all([
        fetchProductionRecipesAPI(),
        fetchProductionOrdersAPI(),
        fetchWarehouseInventoryStatusAPI(),
      ]);
      setRecipes(nextRecipes);
      setOrders(nextOrders);
      setStatus(nextStatus);
    } catch (error) {
      showError(typeof error === "string" ? error : "Could not load production data");
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (orderForm.warehouseId) {
      fetchWarehouseStockBalancesAPI({
        warehouseId: orderForm.warehouseId,
        limit: 2000,
      }).then(setBalances).catch((error) => {
        showError(typeof error === "string" ? error : "Could not load warehouse batches");
      });
    } else {
      setBalances([]);
    }
  }, [orderForm.warehouseId, showError]);

  const handleRecipeChange = (recipeId) => {
    const recipe = recipes.find((entry) => Number(entry.id) === Number(recipeId));
    const plannedQuantity = Number(orderForm.plannedQuantity);
    setOrderForm((current) => ({
      ...current,
      recipeId,
      inputs: recipe
        ? (recipe.items || []).map((item) => ({
          productId: Number(item.productId),
          productBatchId: "",
          plannedQuantity: Math.round(
            (Number(item.quantityPerYield) * plannedQuantity /
              Number(recipe.yieldQuantity) + Number.EPSILON) * 1000,
          ) / 1000,
          quantityUnit: item.quantityUnit,
        }))
        : [],
    }));
  };

  const updateRecipeItem = (index, field, value) => {
    setRecipeForm((current) => ({
      ...current,
      items: current.items.map((item, itemIndex) =>
        itemIndex === index
          ? {
            ...item,
            [field]: value,
            ...(field === "productId"
              ? { quantityUnit: products.find((product) => Number(product.id) === Number(value))?.baseUnit || "PCS" }
              : {}),
          }
          : item,
      ),
    }));
  };

  const handleCreateRecipe = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...recipeForm,
        finishedProductId: Number(recipeForm.finishedProductId),
        yieldQuantity: Number(recipeForm.yieldQuantity),
        yieldUnit: products.find((product) => Number(product.id) === Number(recipeForm.finishedProductId))?.baseUnit || "PCS",
        items: recipeForm.items.map((item) => ({
          ...item,
          productId: Number(item.productId),
          quantityPerYield: Number(item.quantityPerYield),
        })),
      };
      await createProductionRecipeAPI(payload);
      setRecipeForm(emptyRecipe());
      await loadData();
      showSuccess("Production recipe created");
    } catch (error) {
      showError(typeof error === "string" ? error : "Could not save production recipe");
    } finally {
      setSaving(false);
    }
  };

  const addRecipeIngredient = () => {
    setRecipeForm((current) => ({
      ...current,
      items: [...current.items, { productId: "", quantityPerYield: 1, quantityUnit: "PCS" }],
    }));
  };

  const removeRecipeIngredient = (index) => {
    setRecipeForm((current) => ({
      ...current,
      items: current.items.filter((_, itemIndex) => itemIndex !== index),
    }));
  };

  const addInputSplit = (productId) => {
    const ingredient = expectedInputs.find((item) => item.productId === Number(productId));
    if (!ingredient) return;
    setOrderForm((current) => ({
      ...current,
      inputs: [
        ...current.inputs,
        {
          productId: ingredient.productId,
          productBatchId: "",
          plannedQuantity: 0,
          quantityUnit: ingredient.quantityUnit,
        },
      ],
    }));
  };

  const handlePlannedQuantityChange = (value) => {
    const plannedQuantity = Number(value);
    setOrderForm((current) => ({
      ...current,
      plannedQuantity: value,
      inputs: current.inputs.map((input) => {
        const ingredient = selectedRecipe?.items?.find(
          (item) => Number(item.productId) === Number(input.productId),
        );
        if (!ingredient) return input;
        const expected = plannedQuantity > 0
          ? Number(ingredient.quantityPerYield) * plannedQuantity /
            Number(selectedRecipe.yieldQuantity)
          : 0;
        const otherAllocations = current.inputs
          .filter((entry) => Number(entry.productId) === Number(input.productId) && entry !== input)
          .reduce((sum, entry) => sum + Number(entry.plannedQuantity || 0), 0);
        const isFirstAllocation = current.inputs.find(
          (entry) => Number(entry.productId) === Number(input.productId),
        ) === input;
        return isFirstAllocation
          ? { ...input, plannedQuantity: Math.max(0, Math.round((expected - otherAllocations) * 1000) / 1000) }
          : input;
      }),
    }));
  };

  const updateInput = (index, field, value) => {
    setOrderForm((current) => ({
      ...current,
      inputs: current.inputs.map((input, inputIndex) =>
        inputIndex === index ? { ...input, [field]: value } : input,
      ),
    }));
  };

  const handleCreateOrder = async (event) => {
    event.preventDefault();
    if (!selectedRecipe || !orderForm.warehouseId) {
      showError("Choose an active recipe and warehouse");
      return;
    }
    setSaving(true);
    try {
      await createProductionOrderAPI({
        recipeId: Number(orderForm.recipeId),
        productId: Number(selectedRecipe.finishedProductId),
        warehouseId: Number(orderForm.warehouseId),
        plannedQuantity: Number(orderForm.plannedQuantity),
        quantityUnit: selectedRecipe.yieldUnit,
        notes: orderForm.notes,
        inputs: orderForm.inputs.map((input) => ({
          ...input,
          plannedQuantity: Number(input.plannedQuantity),
        productBatchId: input.productBatchId && input.productBatchId !== "UNBATCHED"
          ? Number(input.productBatchId)
          : null,
        })),
      });
      setOrderForm({
        recipeId: "",
        warehouseId: orderForm.warehouseId,
        plannedQuantity: 1,
        inputs: [],
        notes: "",
      });
      await loadData();
      showSuccess("Production order created");
    } catch (error) {
      showError(typeof error === "string" ? error : "Could not create production order");
    } finally {
      setSaving(false);
    }
  };

  const beginCompletion = (order) => {
    const product = products.find((entry) => Number(entry.id) === Number(order.productId));
    setCompletionOrder(order);
    setCompletionForm({
      actualQuantity: Number(order.plannedQuantity),
      quantityUnit: product?.baseUnit || order.quantityUnit,
      batchNumber: `${order.orderNumber}-OUT`,
      mfgDate: today(),
      expiryDate: "",
    });
  };

  const handleCompleteOrder = async (event) => {
    event.preventDefault();
    if (!completionOrder || !completionForm) return;
    setSaving(true);
    try {
      await completeProductionOrderAPI(completionOrder.id, {
        actualQuantity: Number(completionForm.actualQuantity),
        quantityUnit: completionForm.quantityUnit,
        outputs: [{
          batchNumber: completionForm.batchNumber,
          mfgDate: completionForm.mfgDate,
          expiryDate: completionForm.expiryDate,
          quantity: Number(completionForm.actualQuantity),
          quantityUnit: completionForm.quantityUnit,
        }],
      });
      setCompletionOrder(null);
      setCompletionForm(null);
      await Promise.all([
        loadData(),
        refreshProductsAfterInventoryChange("Production completion"),
      ]);
      showSuccess("Production completed and finished batch received");
    } catch (error) {
      showError(typeof error === "string" ? error : "Could not complete production");
    } finally {
      setSaving(false);
    }
  };

  const changeOrder = async (order, action) => {
    setSaving(true);
    try {
      if (action === "start") await startProductionOrderAPI(order.id);
      else await cancelProductionOrderAPI(order.id);
      await loadData();
      showSuccess(action === "start" ? "Production started" : "Production order cancelled");
    } catch (error) {
      showError(typeof error === "string" ? error : "Could not update production order");
    } finally {
      setSaving(false);
    }
  };

  const allocationsFor = (productId) =>
    orderForm.inputs.filter((input) => Number(input.productId) === Number(productId));

  if (loading) {
    return <div style={panelStyle}>Loading production workflows…</div>;
  }

  return (
    <div>
      <ToastContainer toasts={toasts} />
      {status && !status.warehouseStockEnabled && (
        <div style={{ ...panelStyle, background: "#fff7ed", borderColor: "#fed7aa", color: "#9a3412" }}>
          Production orders are unavailable until warehouse stock is enabled and legacy reconciliation is complete.
          Recipe setup remains available. Warehouse activation is currently controlled by the backend safety gate.
        </div>
      )}

      <section style={panelStyle}>
        <h2 style={{ marginTop: 0 }}>Production recipes</h2>
        {canCreate && (
        <form onSubmit={handleCreateRecipe} style={{ display: "grid", gap: 12 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
            <input
              style={inputStyle}
              placeholder="Recipe name"
              value={recipeForm.name}
              onChange={(event) => setRecipeForm({ ...recipeForm, name: event.target.value })}
              required
            />
            <select
              style={inputStyle}
              value={recipeForm.finishedProductId}
              onChange={(event) => setRecipeForm({ ...recipeForm, finishedProductId: event.target.value })}
              required
            >
              <option value="">Finished product</option>
              {products.map((product) => (
                <option key={product.id} value={product.id}>{product.name}</option>
              ))}
            </select>
            <input
              style={inputStyle}
              type="number"
              min="0.001"
              step="0.001"
              placeholder="Recipe yield"
              value={recipeForm.yieldQuantity}
              onChange={(event) => setRecipeForm({ ...recipeForm, yieldQuantity: event.target.value })}
              required
            />
          </div>
          {recipeForm.items.map((item, index) => (
            <div key={index} style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr auto", gap: 10 }}>
              <select
                style={inputStyle}
                value={item.productId}
                onChange={(event) => updateRecipeItem(index, "productId", event.target.value)}
                required
              >
                <option value="">Ingredient product</option>
                {products
                  .filter((product) => Number(product.id) !== Number(recipeForm.finishedProductId))
                  .map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
              </select>
              <input
                style={inputStyle}
                type="number"
                min="0.001"
                step="0.001"
                value={item.quantityPerYield}
                onChange={(event) => updateRecipeItem(index, "quantityPerYield", event.target.value)}
                required
              />
              <span style={{ alignSelf: "center", color: "#64748b" }}>{item.quantityUnit} per yield</span>
              {recipeForm.items.length > 1 && (
                <button type="button" onClick={() => removeRecipeIngredient(index)}>Remove</button>
              )}
            </div>
          ))}
          <div style={{ display: "flex", gap: 10 }}>
            <button type="button" onClick={addRecipeIngredient}>＋ Ingredient</button>
            <button type="submit" disabled={saving}>Save recipe</button>
          </div>
        </form>
        )}
        <div style={{ display: "grid", gap: 12, marginTop: 18 }}>
          <InventoryTableToolbar
            search={recipeFilters.search}
            onSearchChange={(search) => setRecipeFilters((current) => ({ ...current, search }))}
            searchPlaceholder="Search recipe or finished product"
            resultCount={filteredRecipes.length}
            totalCount={recipes.length}
            onReset={() => setRecipeFilters({ search: "", status: "" })}
          >
            <select
              value={recipeFilters.status}
              onChange={(event) => setRecipeFilters((current) => ({ ...current, status: event.target.value }))}
              aria-label="Filter recipes by status"
              style={{ ...inventoryFilterControlStyle, flex: "0 1 160px" }}
            >
              <option value="">All recipe statuses</option>
              {["ACTIVE", "DRAFT", "ARCHIVED"].map((statusValue) => <option key={statusValue} value={statusValue}>{statusValue}</option>)}
            </select>
          </InventoryTableToolbar>
          <div style={{ overflowX: "auto", border: "1px solid #e2e8f0", borderRadius: 10 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ background: "#f8fafc", color: "#475569", textAlign: "left" }}>
                  {["Recipe", "Finished product", "Yield", "Ingredients", "Status"].map((heading) => (
                    <th key={heading} style={tableCellStyle}>{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredRecipes.length ? filteredRecipes.map((recipe) => (
                  <tr key={recipe.id}>
                    <td style={tableCellStyle}><strong>{recipe.name}</strong><div style={{ color: "#64748b", fontSize: 11 }}>Version {recipe.version}</div></td>
                    <td style={tableCellStyle}>{recipe.finishedProduct?.name || `Product #${recipe.finishedProductId}`}</td>
                    <td style={tableCellStyle}>{recipe.yieldQuantity} {recipe.yieldUnit}</td>
                    <td style={tableCellStyle}>{(recipe.items || []).length}</td>
                    <td style={tableCellStyle}><StatusPill value={recipe.status} /></td>
                  </tr>
                )) : (
                  <tr><td colSpan={5} style={{ ...tableCellStyle, textAlign: "center", color: "#64748b" }}>No recipes match these filters.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section style={panelStyle}>
        <h2 style={{ marginTop: 0 }}>Create production order</h2>
        {canCreate && (
        <form onSubmit={handleCreateOrder} style={{ display: "grid", gap: 12 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
            <select
              style={inputStyle}
              value={orderForm.recipeId}
              onChange={(event) => handleRecipeChange(event.target.value)}
              required
            >
              <option value="">Active recipe</option>
              {recipes.filter((recipe) => recipe.status === "ACTIVE").map((recipe) => (
                <option key={recipe.id} value={recipe.id}>{recipe.name} — {recipe.finishedProduct?.name}</option>
              ))}
            </select>
            <select
              style={inputStyle}
              value={orderForm.warehouseId}
              onChange={(event) => setOrderForm({ ...orderForm, warehouseId: event.target.value })}
              required
            >
              <option value="">Production warehouse</option>
              {activeWarehouses.map((warehouse) => (
                <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>
              ))}
            </select>
            <input
              style={inputStyle}
              type="number"
              min="0.001"
              step="0.001"
              value={orderForm.plannedQuantity}
              onChange={(event) => handlePlannedQuantityChange(event.target.value)}
              required
            />
          </div>
          {expectedInputs.map((ingredient) => (
            <div key={ingredient.productId} style={{ ...panelStyle, padding: 12, marginBottom: 0 }}>
              <strong>{ingredient.name}: {ingredient.quantity} {ingredient.quantityUnit} required</strong>
              {allocationsFor(ingredient.productId).map((allocation) => {
                const index = orderForm.inputs.indexOf(allocation);
                const batchOptions = balances.filter(
                  (balance) => Number(balance.productId) === ingredient.productId,
                );
                return (
                  <div key={`${ingredient.productId}-${index}`} style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 10, marginTop: 8 }}>
                    <select
                      style={inputStyle}
                      value={allocation.productBatchId}
                      onChange={(event) => updateInput(index, "productBatchId", event.target.value)}
                      required
                    >
                      <option value="">Choose stock batch</option>
                      {batchOptions.map((balance) => (
                        <option key={balance.id} value={balance.productBatchId || "UNBATCHED"}>
                          {balance.productBatchId
                            ? `${balance.ProductBatch?.batchNumber || `Batch #${balance.productBatchId}`} — ${balance.availableQuantity} available`
                            : `Unbatched stock — ${balance.availableQuantity} available`}
                        </option>
                      ))}
                    </select>
                    <input
                      style={inputStyle}
                      type="number"
                      min="0"
                      step="0.001"
                      value={allocation.plannedQuantity}
                      onChange={(event) => updateInput(index, "plannedQuantity", event.target.value)}
                      required
                    />
                  </div>
                );
              })}
              <button type="button" style={{ marginTop: 8 }} onClick={() => addInputSplit(ingredient.productId)}>
                ＋ Split across another batch
              </button>
            </div>
          ))}
          <textarea
            style={inputStyle}
            placeholder="Production notes"
            value={orderForm.notes}
            onChange={(event) => setOrderForm({ ...orderForm, notes: event.target.value })}
          />
          <button type="submit" disabled={saving || !status?.warehouseStockEnabled || !expectedInputs.length}>
            Create draft order
          </button>
        </form>
        )}
      </section>

      <section style={panelStyle}>
        <h2 style={{ marginTop: 0 }}>Production orders</h2>
        <div style={{ display: "grid", gap: 12 }}>
          <InventoryTableToolbar
            search={orderFilters.search}
            onSearchChange={(search) => setOrderFilters((current) => ({ ...current, search }))}
            searchPlaceholder="Search order, product, or warehouse"
            resultCount={filteredOrders.length}
            totalCount={orders.length}
            onReset={() => setOrderFilters({ search: "", status: "", warehouseId: "" })}
          >
            <select
              value={orderFilters.status}
              onChange={(event) => setOrderFilters((current) => ({ ...current, status: event.target.value }))}
              aria-label="Filter production orders by status"
              style={{ ...inventoryFilterControlStyle, flex: "0 1 160px" }}
            >
              <option value="">All order statuses</option>
              {["DRAFT", "IN_PROGRESS", "COMPLETED", "CANCELLED"].map((statusValue) => <option key={statusValue} value={statusValue}>{statusValue.replace(/_/g, " ")}</option>)}
            </select>
            <select
              value={orderFilters.warehouseId}
              onChange={(event) => setOrderFilters((current) => ({ ...current, warehouseId: event.target.value }))}
              aria-label="Filter production orders by warehouse"
              style={{ ...inventoryFilterControlStyle, flex: "0 1 190px" }}
            >
              <option value="">All warehouses</option>
              {warehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}
            </select>
          </InventoryTableToolbar>
          <div style={{ overflowX: "auto", border: "1px solid #e2e8f0", borderRadius: 10 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ background: "#f8fafc", color: "#475569", textAlign: "left" }}>
                  {["Order", "Product", "Warehouse", "Planned quantity", "Status", "Actions"].map((heading) => (
                    <th key={heading} style={tableCellStyle}>{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredOrders.length ? filteredOrders.map((order) => (
                  <tr key={order.id}>
                    <td style={tableCellStyle}><strong>{order.orderNumber}</strong><div style={{ color: "#64748b", fontSize: 11 }}>{String(order.productionDate || order.createdAt || "").slice(0, 10)}</div></td>
                    <td style={tableCellStyle}>{order.Product?.name || `Product #${order.productId}`}</td>
                    <td style={tableCellStyle}>{order.Warehouse?.name || `Warehouse #${order.warehouseId}`}</td>
                    <td style={tableCellStyle}>{order.plannedQuantity} {order.quantityUnit}</td>
                    <td style={tableCellStyle}><StatusPill value={order.status} /></td>
                    <td style={tableCellStyle}>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {order.status === "DRAFT" && canStart && <button disabled={saving} onClick={() => changeOrder(order, "start")} style={tableActionStyle}>Start</button>}
                        {order.status === "IN_PROGRESS" && canComplete && <button disabled={saving} onClick={() => beginCompletion(order)} style={tableActionStyle}>Complete</button>}
                        {["DRAFT", "IN_PROGRESS"].includes(order.status) && canCancel && <button disabled={saving} onClick={() => changeOrder(order, "cancel")} style={{ ...tableActionStyle, color: "#b91c1c" }}>Cancel</button>}
                      </div>
                    </td>
                  </tr>
                )) : (
                  <tr><td colSpan={6} style={{ ...tableCellStyle, textAlign: "center", color: "#64748b" }}>No production orders match these filters.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {completionOrder && completionForm && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.45)", display: "grid", placeItems: "center", zIndex: 1000, padding: 16 }}>
          <form onSubmit={handleCompleteOrder} style={{ ...panelStyle, width: "min(520px, 100%)", margin: 0 }}>
            <h2 style={{ marginTop: 0 }}>Receive finished batch</h2>
            <div style={{ display: "grid", gap: 10 }}>
              <label>Actual output quantity
                <input style={{ ...inputStyle, width: "100%" }} type="number" min="0.001" step="0.001" required
                  value={completionForm.actualQuantity}
                  onChange={(event) => setCompletionForm({ ...completionForm, actualQuantity: event.target.value })} />
              </label>
              <label>Batch number
                <input style={{ ...inputStyle, width: "100%" }} required maxLength={255}
                  value={completionForm.batchNumber}
                  onChange={(event) => setCompletionForm({ ...completionForm, batchNumber: event.target.value })} />
              </label>
              <label>Manufacturing date
                <input style={{ ...inputStyle, width: "100%" }} type="date"
                  value={completionForm.mfgDate}
                  onChange={(event) => setCompletionForm({ ...completionForm, mfgDate: event.target.value })} />
              </label>
              <label>Expiry date (optional)
                <input style={{ ...inputStyle, width: "100%" }} type="date"
                  value={completionForm.expiryDate}
                  onChange={(event) => setCompletionForm({ ...completionForm, expiryDate: event.target.value })} />
              </label>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
              <button type="button" onClick={() => { setCompletionOrder(null); setCompletionForm(null); }}>Back</button>
              <button type="submit" disabled={saving}>Consume and receive stock</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

const tableCellStyle = {
  padding: "11px 12px",
  borderBottom: "1px solid #e2e8f0",
  textAlign: "left",
  whiteSpace: "nowrap",
};

const tableActionStyle = {
  border: "1px solid #cbd5e1",
  borderRadius: 7,
  padding: "6px 9px",
  background: "#fff",
  color: "#334155",
  cursor: "pointer",
  fontWeight: 600,
};

function StatusPill({ value }) {
  const colors = value === "COMPLETED" || value === "ACTIVE"
    ? { background: "#dcfce7", color: "#15803d" }
    : value === "IN_PROGRESS"
      ? { background: "#dbeafe", color: "#1d4ed8" }
      : value === "CANCELLED" || value === "ARCHIVED"
        ? { background: "#f1f5f9", color: "#64748b" }
        : { background: "#fef3c7", color: "#a16207" };
  return (
    <span style={{ ...colors, display: "inline-flex", padding: "4px 9px", borderRadius: 999, fontSize: 11, fontWeight: 700 }}>
      {String(value || "").replace(/_/g, " ")}
    </span>
  );
}
