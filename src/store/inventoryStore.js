import { create } from 'zustand';
import useAppStore from './appStore';
import {
  fetchWarehousesAPI,
  createWarehouseAPI,
  updateWarehouseAPI,
  deleteWarehouseAPI,
  fetchStockLedgerAPI,
  fetchReorderAlertsAPI,
  fetchStockTransfersAPI,
  createStockTransferAPI,
  receiveStockTransferAPI,
  fetchWarehouseInventoryStatusAPI,
  fetchWarehouseStockBalancesAPI,
  fetchStockAdjustmentsAPI,
  createStockAdjustmentAPI,
  fetchInventoryReconciliationAPI,
  approveInventoryReconciliationAPI,
  updateWarehouseInventorySettingsAPI,
} from '../api/inventory';

const useInventoryStore = create((set, get) => ({
  warehouses: [],
  stockLedger: [],
  reorderAlerts: [],
  transfers: [],
  loadingWarehouses: false,
  loadingLedger: false,
  loadingTransfers: false,
  warehouseInventoryStatus: null,
  warehouseStockBalances: [],
  stockAdjustments: [],
  inventoryReconciliationCases: [],
  inventoryReconciliationPagination: { page: 1, pageSize: 25, total: 0 },
  loadingReconciliation: false,
  loadingWarehouseInventory: false,

  // Warehouses Actions
  loadWarehouses: async () => {
    set({ loadingWarehouses: true });
    try {
      const warehouses = await fetchWarehousesAPI();
      set({ warehouses, loadingWarehouses: false });
      return warehouses;
    } catch (err) {
      set({ loadingWarehouses: false });
      return [];
    }
  },

  addWarehouse: async (payload) => {
    try {
      const res = await createWarehouseAPI(payload);
      await get().loadWarehouses();
      return res;
    } catch (err) {
      throw err;
    }
  },

  editWarehouse: async (id, payload) => {
    try {
      const res = await updateWarehouseAPI(id, payload);
      await get().loadWarehouses();
      return res;
    } catch (err) {
      throw err;
    }
  },

  removeWarehouse: async (id) => {
    try {
      const res = await deleteWarehouseAPI(id);
      await get().loadWarehouses();
      return res;
    } catch (err) {
      throw err;
    }
  },

  // Stock Ledger & Alerts
  loadStockLedger: async (params = {}) => {
    set({ loadingLedger: true });
    try {
      const ledger = await fetchStockLedgerAPI(params);
      set({ stockLedger: ledger, loadingLedger: false });
      return ledger;
    } catch (err) {
      set({ loadingLedger: false });
      return [];
    }
  },

  loadReorderAlerts: async () => {
    try {
      const alerts = await fetchReorderAlertsAPI();
      set({ reorderAlerts: alerts });
      return alerts;
    } catch (err) {
      return [];
    }
  },

  // Stock Transfers
  loadTransfers: async () => {
    set({ loadingTransfers: true });
    try {
      const transfers = await fetchStockTransfersAPI();
      set({ transfers, loadingTransfers: false });
      return transfers;
    } catch (err) {
      set({ loadingTransfers: false });
      return [];
    }
  },

  createTransfer: async (payload) => {
    try {
      const res = await createStockTransferAPI(payload);
      await get().loadTransfers();
      // Dispatching a transfer decrements stock on the source side —
      // refresh products so the Products/POS pages don't keep showing the
      // pre-transfer quantity until an unrelated navigation happens to
      // trigger a reload.
      useAppStore.getState().refreshProducts();
      return res;
    } catch (err) {
      throw err;
    }
  },

  receiveTransfer: async (id) => {
    try {
      const res = await receiveStockTransferAPI(id);
      await get().loadTransfers();
      // Receiving increments stock on the destination side — same
      // staleness problem as createTransfer above.
      useAppStore.getState().refreshProducts();
      return res;
    } catch (err) {
      throw err;
    }
  },

  loadWarehouseInventoryStatus: async () => {
    set({ loadingWarehouseInventory: true });
    try {
      const warehouseInventoryStatus = await fetchWarehouseInventoryStatusAPI();
      set({ warehouseInventoryStatus, loadingWarehouseInventory: false });
      return warehouseInventoryStatus;
    } catch (err) {
      set({ loadingWarehouseInventory: false });
      throw err;
    }
  },

  loadWarehouseStockBalances: async (params = {}) => {
    const warehouseStockBalances = await fetchWarehouseStockBalancesAPI(params);
    set({ warehouseStockBalances });
    return warehouseStockBalances;
  },

  loadStockAdjustments: async (params = {}) => {
    const stockAdjustments = await fetchStockAdjustmentsAPI(params);
    set({ stockAdjustments });
    return stockAdjustments;
  },

  createStockAdjustment: async (payload) => {
    const result = await createStockAdjustmentAPI(payload);
    await Promise.all([
      get().loadStockAdjustments(),
      get().loadWarehouseStockBalances(),
      get().loadStockLedger(),
    ]);
    useAppStore.getState().refreshProducts();
    return result;
  },

  loadInventoryReconciliation: async (params = {}) => {
    set({ loadingReconciliation: true });
    try {
      const response = await fetchInventoryReconciliationAPI(params);
      const inventoryReconciliationCases = response.data;
      set({
        inventoryReconciliationCases,
        inventoryReconciliationPagination: response.pagination,
      });
      return inventoryReconciliationCases;
    } finally {
      set({ loadingReconciliation: false });
    }
  },

  approveInventoryReconciliation: async (id, payload) => {
    const response = await approveInventoryReconciliationAPI(id, payload);
    useAppStore.getState().refreshProducts();
    return response;
  },

  updateWarehouseInventorySettings: async (payload) => {
    const warehouseInventoryStatus = await updateWarehouseInventorySettingsAPI(payload);
    set((state) => ({
      warehouseInventoryStatus: {
        ...state.warehouseInventoryStatus,
        ...warehouseInventoryStatus,
      },
    }));
    return warehouseInventoryStatus;
  },
}));

export default useInventoryStore;
