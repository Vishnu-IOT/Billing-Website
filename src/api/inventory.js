import { axios, BASE_URL, getAuthHeaders } from './client';

// Warehouses API
export async function fetchWarehousesAPI() {
  try {
    const response = await axios.get(`${BASE_URL}/inventory/warehouses`, getAuthHeaders());
    return response.data?.data || [];
  } catch (err) {
    console.error('fetchWarehousesAPI error:', err);
    return [];
  }
}

export async function createWarehouseAPI(payload) {
  try {
    const response = await axios.post(`${BASE_URL}/inventory/warehouses`, payload, getAuthHeaders());
    return response.data;
  } catch (err) {
    console.error('createWarehouseAPI error:', err);
    throw err.response?.data?.message || err.message;
  }
}

export async function updateWarehouseAPI(id, payload) {
  try {
    const response = await axios.put(`${BASE_URL}/inventory/warehouses/${id}`, payload, getAuthHeaders());
    return response.data;
  } catch (err) {
    console.error('updateWarehouseAPI error:', err);
    throw err.response?.data?.message || err.message;
  }
}

export async function deleteWarehouseAPI(id) {
  try {
    const response = await axios.delete(`${BASE_URL}/inventory/warehouses/${id}`, getAuthHeaders());
    return response.data;
  } catch (err) {
    console.error('deleteWarehouseAPI error:', err);
    throw err.response?.data?.message || err.message;
  }
}

// Stock Ledger & Reorder Alerts
export async function fetchStockLedgerAPI(params = {}) {
  try {
    const response = await axios.get(`${BASE_URL}/inventory/ledger`, {
      params,
      ...getAuthHeaders(),
    });
    return response.data?.data || [];
  } catch (err) {
    console.error('fetchStockLedgerAPI error:', err);
    return [];
  }
}

export async function fetchReorderAlertsAPI() {
  try {
    const response = await axios.get(`${BASE_URL}/inventory/reorder-alerts`, getAuthHeaders());
    return response.data?.data || [];
  } catch (err) {
    console.error('fetchReorderAlertsAPI error:', err);
    return [];
  }
}

// Stock Transfers
export async function fetchStockTransfersAPI() {
  try {
    const response = await axios.get(`${BASE_URL}/inventory/transfers`, getAuthHeaders());
    return response.data?.data || [];
  } catch (err) {
    console.error('fetchStockTransfersAPI error:', err);
    return [];
  }
}

export async function createStockTransferAPI(payload) {
  try {
    const response = await axios.post(`${BASE_URL}/inventory/transfers`, payload, getAuthHeaders());
    return response.data;
  } catch (err) {
    console.error('createStockTransferAPI error:', err);
    throw err.response?.data?.message || err.message;
  }
}

export async function receiveStockTransferAPI(id) {
  try {
    const response = await axios.post(`${BASE_URL}/inventory/transfers/${id}/receive`, {}, getAuthHeaders());
    return response.data;
  } catch (err) {
    console.error('receiveStockTransferAPI error:', err);
    throw err.response?.data?.message || err.message;
  }
}

const throwInventoryRequestError = (err, action) => {
  console.error(`${action} error:`, err);
  throw err.response?.data?.message || err.message;
};

export async function fetchCompanyProductSettingsAPI() {
  try {
    const response = await axios.get(
      `${BASE_URL}/inventory/product-settings`,
      getAuthHeaders(),
    );
    return response.data?.data || [];
  } catch (err) {
    throwInventoryRequestError(err, 'fetchCompanyProductSettingsAPI');
  }
}

export async function saveCompanyProductSettingsAPI(productId, payload) {
  try {
    const response = await axios.put(
      `${BASE_URL}/inventory/product-settings/${encodeURIComponent(productId)}`,
      payload,
      getAuthHeaders(),
    );
    return response.data?.data;
  } catch (err) {
    throwInventoryRequestError(err, 'saveCompanyProductSettingsAPI');
  }
}

export async function fetchProductInventoryBatchesAPI(params = {}) {
  try {
    const response = await axios.get(
      `${BASE_URL}/inventory/batches`,
      { params, ...getAuthHeaders() },
    );
    return {
      data: response.data?.data || [],
      pagination: response.data?.pagination || { page: 1, pageSize: 50, total: 0 },
    };
  } catch (err) {
    throwInventoryRequestError(err, 'fetchProductInventoryBatchesAPI');
  }
}

export async function fetchWarehouseInventoryStatusAPI() {
  try {
    const response = await axios.get(
      `${BASE_URL}/inventory/warehouse-stock/status`,
      getAuthHeaders(),
    );
    return response.data?.data;
  } catch (err) {
    throwInventoryRequestError(err, 'fetchWarehouseInventoryStatusAPI');
  }
}

export async function fetchWarehouseStockBalancesAPI(params = {}) {
  try {
    const response = await axios.get(
      `${BASE_URL}/inventory/warehouse-stock/balances`,
      { params, ...getAuthHeaders() },
    );
    return response.data?.data || [];
  } catch (err) {
    throwInventoryRequestError(err, 'fetchWarehouseStockBalancesAPI');
  }
}

export async function fetchStockAdjustmentsAPI(params = {}) {
  try {
    const response = await axios.get(
      `${BASE_URL}/inventory/warehouse-stock/adjustments`,
      { params, ...getAuthHeaders() },
    );
    return response.data?.data || [];
  } catch (err) {
    throwInventoryRequestError(err, 'fetchStockAdjustmentsAPI');
  }
}

export async function createStockAdjustmentAPI(payload) {
  try {
    const response = await axios.post(
      `${BASE_URL}/inventory/warehouse-stock/adjustments`,
      payload,
      getAuthHeaders(),
    );
    return response.data;
  } catch (err) {
    throwInventoryRequestError(err, 'createStockAdjustmentAPI');
  }
}

export async function fetchInventoryReconciliationAPI(params = {}) {
  try {
    const response = await axios.get(
      `${BASE_URL}/inventory/warehouse-stock/reconciliation`,
      { params, ...getAuthHeaders() },
    );
    return {
      data: response.data?.data || [],
      pagination: response.data?.pagination || { page: 1, pageSize: 25, total: 0 },
    };
  } catch (err) {
    throwInventoryRequestError(err, 'fetchInventoryReconciliationAPI');
  }
}

export async function approveInventoryReconciliationAPI(id, payload) {
  try {
    const response = await axios.post(
      `${BASE_URL}/inventory/warehouse-stock/reconciliation/${id}/approve`,
      payload,
      getAuthHeaders(),
    );
    return response.data;
  } catch (err) {
    throwInventoryRequestError(err, 'approveInventoryReconciliationAPI');
  }
}

export async function updateWarehouseInventorySettingsAPI(payload) {
  try {
    const response = await axios.put(
      `${BASE_URL}/inventory/warehouse-stock/settings`,
      payload,
      getAuthHeaders(),
    );
    return response.data?.data;
  } catch (err) {
    throwInventoryRequestError(err, 'updateWarehouseInventorySettingsAPI');
  }
}

export async function fetchProductPackConfigurationsAPI() {
  try {
    const response = await axios.get(
      `${BASE_URL}/inventory/pack-configurations`,
      getAuthHeaders(),
    );
    return response.data?.data || [];
  } catch (err) {
    throwInventoryRequestError(err, 'fetchProductPackConfigurationsAPI');
  }
}

export async function saveProductPackConfigurationAPI(payload) {
  try {
    const response = await axios.post(
      `${BASE_URL}/inventory/pack-configurations`,
      payload,
      getAuthHeaders(),
    );
    return response.data?.data;
  } catch (err) {
    throwInventoryRequestError(err, 'saveProductPackConfigurationAPI');
  }
}

export async function fetchPackingOrdersAPI() {
  try {
    const response = await axios.get(
      `${BASE_URL}/inventory/packing/orders`,
      getAuthHeaders(),
    );
    return response.data?.data || [];
  } catch (err) {
    throwInventoryRequestError(err, 'fetchPackingOrdersAPI');
  }
}

export async function completePackingOrderAPI(payload) {
  try {
    const response = await axios.post(
      `${BASE_URL}/inventory/packing/orders`,
      payload,
      getAuthHeaders(),
    );
    return response.data?.data;
  } catch (err) {
    throwInventoryRequestError(err, 'completePackingOrderAPI');
  }
}

export async function cancelPackingOrderAPI(id, payload) {
  try {
    const response = await axios.post(
      `${BASE_URL}/inventory/packing/orders/${encodeURIComponent(id)}/cancel`,
      payload,
      getAuthHeaders(),
    );
    return response.data?.data;
  } catch (err) {
    throwInventoryRequestError(err, 'cancelPackingOrderAPI');
  }
}

export async function fetchProductionRecipesAPI() {
  try {
    const response = await axios.get(
      `${BASE_URL}/inventory/production/recipes`,
      getAuthHeaders(),
    );
    return response.data?.data || [];
  } catch (err) {
    throwInventoryRequestError(err, 'fetchProductionRecipesAPI');
  }
}

export async function createProductionRecipeAPI(payload) {
  try {
    const response = await axios.post(
      `${BASE_URL}/inventory/production/recipes`,
      payload,
      getAuthHeaders(),
    );
    return response.data?.data;
  } catch (err) {
    throwInventoryRequestError(err, 'createProductionRecipeAPI');
  }
}

export async function fetchProductionOrdersAPI() {
  try {
    const response = await axios.get(
      `${BASE_URL}/inventory/production/orders`,
      getAuthHeaders(),
    );
    return response.data?.data || [];
  } catch (err) {
    throwInventoryRequestError(err, 'fetchProductionOrdersAPI');
  }
}

export async function createProductionOrderAPI(payload) {
  try {
    const response = await axios.post(
      `${BASE_URL}/inventory/production/orders`,
      payload,
      getAuthHeaders(),
    );
    return response.data?.data;
  } catch (err) {
    throwInventoryRequestError(err, 'createProductionOrderAPI');
  }
}

export async function startProductionOrderAPI(id) {
  try {
    const response = await axios.post(
      `${BASE_URL}/inventory/production/orders/${id}/start`,
      {},
      getAuthHeaders(),
    );
    return response.data?.data;
  } catch (err) {
    throwInventoryRequestError(err, 'startProductionOrderAPI');
  }
}

export async function completeProductionOrderAPI(id, payload) {
  try {
    const response = await axios.post(
      `${BASE_URL}/inventory/production/orders/${id}/complete`,
      payload,
      getAuthHeaders(),
    );
    return response.data?.data;
  } catch (err) {
    throwInventoryRequestError(err, 'completeProductionOrderAPI');
  }
}

export async function cancelProductionOrderAPI(id) {
  try {
    const response = await axios.post(
      `${BASE_URL}/inventory/production/orders/${id}/cancel`,
      {},
      getAuthHeaders(),
    );
    return response.data?.data;
  } catch (err) {
    throwInventoryRequestError(err, 'cancelProductionOrderAPI');
  }
}
