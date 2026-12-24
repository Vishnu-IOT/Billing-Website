import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import useAppStore from '../../store/appStore';
import { useDebounce } from '../../hooks/useDebounce';
import {
  cancelPackingOrderAPI,
  completePackingOrderAPI,
  fetchCompanyProductSettingsAPI,
  fetchPackingOrdersAPI,
  fetchProductInventoryBatchesAPI,
  fetchProductPackConfigurationsAPI,
  saveCompanyProductSettingsAPI,
  saveProductPackConfigurationAPI,
} from '../../api/inventory';
import { fetchProductBatchesAPI } from '../../api/products';
import SearchableOptionSelect from '../../components/shared/SearchableOptionSelect';
import InventoryTableToolbar from './InventoryTableToolbar';
import {
  getBatchAvailableQuantity,
  getProductInventoryMetrics,
} from './productInventoryMetrics';
import {
  calculatePackSellingPrice,
  convertPackQuantity,
  isGramPackUnit,
  packQuantityToKilograms,
} from './productPackUnits';
import {
  FiArrowLeft,
  FiAlertTriangle,
  FiBox,
  FiCalendar,
  FiCheckCircle,
  FiDroplet,
  FiEye,
  FiEyeOff,
  FiPackage,
  FiPlus,
  FiSearch,
  FiTrash2,
} from 'react-icons/fi';

const cardStyle = {
  background: '#fff',
  border: '1px solid #e2e8f0',
  borderRadius: 12,
  padding: 18,
};
const inputStyle = {
  width: '100%',
  minHeight: 42,
  border: '1px solid #cbd5e1',
  borderRadius: 8,
  padding: '8px 12px',
  fontSize: 15,
  boxSizing: 'border-box',
};
const compactInputStyle = {
  ...inputStyle,
  minHeight: 34,
  borderRadius: 6,
  padding: '6px 9px',
  fontSize: 12,
};
const packingInputStyle = {
  ...compactInputStyle,
  minHeight: 36,
  padding: '7px 10px',
  fontSize: 14,
};
const inventoryFormLabelStyle = {
  display: 'grid',
  gap: 4,
  color: '#253247',
  fontSize: 13,
  fontWeight: 600,
};
const emptyPackConfigurationForm = {
  rawMaterialProductId: '',
  finishedProductId: '',
  rawQuantityPerPack: '',
  rawQuantityUnit: 'GRAM',
  inventoryType: 'FINISHED_GOOD',
  allowDirectSale: true,
  isActive: true,
};
const buttonStyle = {
  minHeight: 40,
  border: 0,
  borderRadius: 8,
  padding: '9px 14px',
  background: '#2563eb',
  color: '#fff',
  fontWeight: 700,
  cursor: 'pointer',
};
const tableStyle = { width: '100%', borderCollapse: 'collapse', minWidth: 1120 };
const cellStyle = {
  borderBottom: '1px solid #e2e8f0',
  padding: '11px 9px',
  textAlign: 'left',
  verticalAlign: 'top',
};

const unwrapList = (value) => Array.isArray(value) ? value : value?.data || [];
const productName = (product) => product?.name || `Product ${product?.id || ''}`;
const productOption = (product) => ({
  value: String(product.id),
  label: `${productName(product)}${product.sku ? ` · ${product.sku}` : ''}`,
});
const stockLabel = (batch) =>
  `${batch.batchNumber} · ${Number(batch.availableQuantity || 0)} ${batch.quantityUnit || ''}`.trim();
const batchStatusOptions = [
  { value: '', label: 'All statuses' },
  { value: 'VERIFIED', label: 'Verified' },
  { value: 'PENDING', label: 'Needs count' },
  { value: 'ARCHIVED', label: 'Archived' },
];
const batchAvailabilityOptions = [
  { value: '', label: 'Any quantity' },
  { value: 'IN_STOCK', label: 'In stock' },
  { value: 'OUT_OF_STOCK', label: 'Out of stock' },
];
const inventoryTypeOptions = [
  { value: 'MERCHANDISE', label: 'Merchandise' },
  { value: 'RAW_MATERIAL', label: 'Raw material' },
  { value: 'FINISHED_GOOD', label: 'Finished good' },
];
const productStatusFilterOptions = [
  { value: 'ALL', label: 'All statuses' },
  { value: 'AVAILABLE', label: 'Available' },
  { value: 'LOW_STOCK', label: 'Low stock' },
  { value: 'OUT_OF_STOCK', label: 'Out of stock' },
  { value: 'EXPIRING_SOON', label: 'Expiring soon' },
  { value: 'INACTIVE', label: 'Inactive' },
];
const formatQuantity = (quantity, unit = '') =>
  `${Number(quantity || 0).toLocaleString('en-IN', { maximumFractionDigits: 3 })} ${unit}`.trim();
const formatDate = (value) => value
  ? new Date(value).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
  : '—';
const formatCurrency = (value) =>
  `₹${Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const formatPackSize = (rawQuantityPerPack) => {
  const quantityInGrams = Number(rawQuantityPerPack || 0) * 1000;
  if (!quantityInGrams) return '—';
  return quantityInGrams >= 1000
    ? `${Number((quantityInGrams / 1000).toFixed(3))} kg`
    : `${Number(quantityInGrams.toFixed(3))}g`;
};
const productStockStatus = (product, setting, availableQuantity) => {
  if (product?.isActive === false || setting?.isActive === false) return 'INACTIVE';
  const quantity = Number(availableQuantity ?? product?.stockQuantity ?? 0);
  if (quantity <= 0) return 'OUT_OF_STOCK';
  const minimum = Number(product?.minStockLevel || 0);
  if (minimum > 0 && quantity <= minimum) return 'LOW_STOCK';
  return 'AVAILABLE';
};
const batchIsExpiringSoon = (batch) => {
  if (batch?.reconciliationStatus !== 'VERIFIED' || Number(batch.availableQuantity || 0) <= 0 || !batch.expiryDate) {
    return false;
  }
  const expiryDate = new Date(`${String(batch.expiryDate).slice(0, 10)}T23:59:59`);
  const daysUntilExpiry = Math.ceil((expiryDate.getTime() - Date.now()) / 86400000);
  return daysUntilExpiry >= 0 && daysUntilExpiry <= 30;
};
const inventoryProductStatus = (product, setting, batches, inventoryType) => {
  const availableQuantity = Array.isArray(batches)
    ? getProductInventoryMetrics(product, inventoryType, batches).availableQuantity
    : undefined;
  const stockStatus = productStockStatus(product, setting, availableQuantity);
  if (stockStatus !== 'AVAILABLE') return stockStatus;
  return (batches || []).some(batchIsExpiringSoon) ? 'EXPIRING_SOON' : stockStatus;
};

export default function ProductInventoryHub() {
  const products = useAppStore((state) => state.products);
  const categories = useAppStore((state) => state.categories);
  const brands = useAppStore((state) => state.brands);
  const refreshProducts = useAppStore((state) => state.refreshProducts);
  const [settings, setSettings] = useState([]);
  const [packConfigurations, setPackConfigurations] = useState([]);
  const [orders, setOrders] = useState([]);
  const [inventoryBatches, setInventoryBatches] = useState([]);
  const [batchPage, setBatchPage] = useState(1);
  const [batchPagination, setBatchPagination] = useState({ page: 1, pageSize: 50, total: 0 });
  const [batchFilters, setBatchFilters] = useState({
    status: '',
    categoryId: '',
    brandId: '',
    expiryFrom: '',
    expiryTo: '',
    availability: '',
  });
  const [activeTab, setActiveTab] = useState('management');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 250);
  const [productSearch, setProductSearch] = useState('');
  const [productFilters, setProductFilters] = useState({
    type: 'ALL',
    status: 'ALL',
    categoryId: '',
    brandId: '',
  });
  const [productPage, setProductPage] = useState(1);
  const [productBatchesById, setProductBatchesById] = useState({});
  const previousProductsRef = useRef(products);
  const [expiringBatchCount, setExpiringBatchCount] = useState(0);
  const [excludedOutputProductIds, setExcludedOutputProductIds] = useState([]);
  const [showAddOutputProduct, setShowAddOutputProduct] = useState(false);
  const [outputProductToAdd, setOutputProductToAdd] = useState('');
  const [selectedProductId, setSelectedProductId] = useState(null);
  const [productDetailTab, setProductDetailTab] = useState('overview');
  const [productDetailBatches, setProductDetailBatches] = useState([]);
  const [productDetailLoading, setProductDetailLoading] = useState(false);
  const [productDetailRefresh, setProductDetailRefresh] = useState(0);
  const [inventoryLoading, setInventoryLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [configurationForm, setConfigurationForm] = useState(emptyPackConfigurationForm);
  const [editingConfigurationId, setEditingConfigurationId] = useState(null);
  const [showInactivePackConfigurations, setShowInactivePackConfigurations] = useState(false);
  const [packingForm, setPackingForm] = useState({
    rawMaterialProductId: '',
    sourceProductBatchId: '',
    wastageQuantity: '0',
    wastageUnit: 'KG',
    productionDate: new Date().toISOString().slice(0, 10),
    notes: '',
  });
  const [rawBatches, setRawBatches] = useState([]);
  const [batchLoading, setBatchLoading] = useState(false);
  const [outputValues, setOutputValues] = useState({});
  const updateBatchFilter = (key, value) => {
    setBatchFilters((current) => ({ ...current, [key]: value }));
    setBatchPage(1);
  };
  const resetBatchFilters = () => {
    setSearch('');
    setBatchFilters({
      status: '',
      categoryId: '',
      brandId: '',
      expiryFrom: '',
      expiryTo: '',
      availability: '',
    });
    setBatchPage(1);
  };

  const reload = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [nextSettings, nextConfigurations, nextOrders] = await Promise.all([
        fetchCompanyProductSettingsAPI(),
        fetchProductPackConfigurationsAPI(),
        fetchPackingOrdersAPI(),
      ]);
      setSettings(unwrapList(nextSettings));
      setPackConfigurations(unwrapList(nextConfigurations));
      setOrders(unwrapList(nextOrders));
    } catch (requestError) {
      setError(typeof requestError === 'string' ? requestError : requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  useEffect(() => {
    if (products.length) return;
    refreshProducts().catch((requestError) => {
      setError(requestError.message || 'Failed to load products');
    });
  }, [products.length, refreshProducts]);

  useEffect(() => {
    if (previousProductsRef.current === products) return;
    previousProductsRef.current = products;
    setProductBatchesById({});
  }, [products]);

  useEffect(() => {
    if (activeTab !== 'stock') return undefined;
    let active = true;
    setInventoryLoading(true);
    fetchProductInventoryBatchesAPI({
      page: batchPage,
      pageSize: 50,
      search: debouncedSearch,
      ...batchFilters,
    }).then((result) => {
      if (!active) return;
      setInventoryBatches(unwrapList(result));
      setBatchPagination(result.pagination || { page: 1, pageSize: 50, total: 0 });
    }).catch((requestError) => {
      if (active) setError(typeof requestError === 'string' ? requestError : requestError.message);
    }).finally(() => {
      if (active) setInventoryLoading(false);
    });
    return () => { active = false; };
  }, [activeTab, batchPage, batchFilters, debouncedSearch]);

  useEffect(() => {
    if (activeTab !== 'management' || !selectedProductId) {
      setProductDetailBatches([]);
      return undefined;
    }
    let active = true;
    setProductDetailLoading(true);
    fetchProductBatchesAPI(Number(selectedProductId))
      .then((result) => {
        if (active) setProductDetailBatches(unwrapList(result));
      })
      .catch((requestError) => {
        if (active) {
          setProductDetailBatches([]);
          setError(typeof requestError === 'string' ? requestError : requestError.message);
        }
      })
      .finally(() => {
        if (active) setProductDetailLoading(false);
      });
    return () => { active = false; };
  }, [activeTab, selectedProductId, productDetailRefresh, products]);

  const productById = useMemo(
    () => new Map(products.map((product) => [Number(product.id), product])),
    [products],
  );
  const productSettingById = useMemo(
    () => new Map(settings.map((setting) => [Number(setting.productId), setting])),
    [settings],
  );
  const inventoryTypeById = useMemo(() => {
    const typeById = new Map();
    settings.forEach((setting) => {
      typeById.set(Number(setting.productId), setting.inventoryType);
    });
    packConfigurations.forEach((configuration) => {
      const rawMaterialId = Number(configuration.rawMaterialProductId);
      const finishedProductId = Number(configuration.finishedProductId);
      if (!typeById.has(rawMaterialId)) typeById.set(rawMaterialId, 'RAW_MATERIAL');
      if (!typeById.has(finishedProductId)) typeById.set(finishedProductId, 'FINISHED_GOOD');
    });
    return typeById;
  }, [settings, packConfigurations]);
  const inventoryProductType = (product) =>
    inventoryTypeById.get(Number(product?.id)) || 'MERCHANDISE';
  const getOverallProductStock = (product) => {
    const metrics = getProductInventoryMetrics(
      product,
      inventoryProductType(product),
      productBatchesById[Number(product?.id)],
    );
    return formatQuantity(metrics.availableQuantity, product?.baseUnit || 'PCS');
  };
  const filteredProducts = useMemo(() => {
    const query = productSearch.trim().toLowerCase();
    return products.filter((product) => {
      const productId = Number(product.id);
      const type = inventoryTypeById.get(productId) || 'MERCHANDISE';
      const status = inventoryProductStatus(
        product,
        productSettingById.get(productId),
        productBatchesById[productId],
        type,
      );
      if (productFilters.type !== 'ALL' && type !== productFilters.type) return false;
      if (productFilters.status !== 'ALL' && status !== productFilters.status) return false;
      if (productFilters.categoryId &&
        String(product.categoryId) !== String(productFilters.categoryId)) return false;
      if (productFilters.brandId &&
        String(product.brandId) !== String(productFilters.brandId)) return false;
      return !query || [
        productName(product),
        product.sku,
        product.barcode,
      ].some((value) => String(value || '').toLowerCase().includes(query));
    });
  }, [
    products,
    productSearch,
    productFilters,
    inventoryTypeById,
    productSettingById,
    productBatchesById,
  ]);
  const productPageSize = 25;
  const productPageCount = Math.max(1, Math.ceil(filteredProducts.length / productPageSize));
  const pageProducts = useMemo(
    () => filteredProducts.slice(
      (productPage - 1) * productPageSize,
      productPage * productPageSize,
    ),
    [filteredProducts, productPage],
  );
  const pageProductIds = useMemo(
    () => pageProducts.map((product) => Number(product.id)),
    [pageProducts],
  );
  useEffect(() => {
    if (productPage > productPageCount) setProductPage(productPageCount);
  }, [productPage, productPageCount]);
  useEffect(() => {
    let active = true;
    const today = new Date();
    const expiryWindowEnd = new Date(today);
    expiryWindowEnd.setDate(expiryWindowEnd.getDate() + 30);
    fetchProductInventoryBatchesAPI({
      page: 1,
      pageSize: 1,
      status: 'VERIFIED',
      availability: 'IN_STOCK',
      expiryFrom: today.toISOString().slice(0, 10),
      expiryTo: expiryWindowEnd.toISOString().slice(0, 10),
    }).then((result) => {
      if (active) setExpiringBatchCount(Number(result.pagination?.total || 0));
    }).catch((requestError) => {
      if (active) {
        setError(typeof requestError === 'string' ? requestError : requestError.message);
      }
    });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (activeTab !== 'management' || selectedProductId) return undefined;
    const finishedProductIds = products
      .filter((product) => inventoryTypeById.get(Number(product.id)) === 'FINISHED_GOOD')
      .map((product) => Number(product.id));
    const productIdsToLoad = [...new Set([...pageProductIds, ...finishedProductIds])];
    const missingIds = productIdsToLoad.filter((productId) =>
      !Object.prototype.hasOwnProperty.call(productBatchesById, productId));
    if (!missingIds.length) return undefined;

    let active = true;
    const loadBatches = async () => {
      let firstError = '';
      const loaded = {};
      for (let index = 0; index < missingIds.length; index += 8) {
        const results = await Promise.all(missingIds.slice(index, index + 8).map(async (productId) => {
          try {
            return { productId, batches: unwrapList(await fetchProductBatchesAPI(productId)) };
          } catch (requestError) {
            return {
              productId,
              error: typeof requestError === 'string' ? requestError : requestError.message,
            };
          }
        }));
        if (!active) return;
        results.forEach((result) => {
          loaded[result.productId] = result.batches || null;
          if (!firstError && result.error) firstError = result.error;
        });
      }
      if (!active) return;
      setProductBatchesById((current) => ({ ...current, ...loaded }));
      if (firstError) setError(firstError);
    };
    loadBatches();
    return () => { active = false; };
  }, [
    activeTab,
    selectedProductId,
    pageProductIds,
    products,
    inventoryTypeById,
    productBatchesById,
    productDetailRefresh,
  ]);
  const inventoryCounts = useMemo(() => {
    const counts = {
      all: products.length,
      raw: 0,
      finished: 0,
      rawStock: 0,
      finishedStock: 0,
      lowStock: 0,
    };
    products.forEach((product) => {
      const productId = Number(product.id);
      const type = inventoryTypeById.get(productId);
      if (type === 'RAW_MATERIAL') {
        counts.raw += 1;
        if (product.baseUnit === 'KG') counts.rawStock += Number(product.stockQuantity || 0);
      }
      if (type === 'FINISHED_GOOD') {
        counts.finished += 1;
        if (product.baseUnit === 'PCS') {
          counts.finishedStock += getProductInventoryMetrics(
            product,
            type,
            productBatchesById[productId],
          ).availableQuantity;
        }
      }
      const status = productStockStatus(product, productSettingById.get(productId));
      if (status === 'LOW_STOCK' || status === 'OUT_OF_STOCK') counts.lowStock += 1;
    });
    return counts;
  }, [products, inventoryTypeById, productSettingById, productBatchesById]);
  const finishedStockLoading = products.some((product) =>
    inventoryTypeById.get(Number(product.id)) === 'FINISHED_GOOD' &&
    !Object.prototype.hasOwnProperty.call(productBatchesById, Number(product.id)));
  const selectedProduct = selectedProductId
    ? productById.get(Number(selectedProductId))
    : null;
  const selectedProductType = inventoryProductType(selectedProduct);
  const selectedProductConfigurations = packConfigurations.filter((configuration) =>
    Number(configuration.rawMaterialProductId) === Number(selectedProductId) ||
    Number(configuration.finishedProductId) === Number(selectedProductId));
  const selectedProductBatchIds = new Set(productDetailBatches.map((batch) => Number(batch.id)));
  const selectedProductSourceOrders = orders.filter((order) =>
    Number(order.sourceBatch?.productId || order.sourceBatch?.Product?.id) === Number(selectedProductId) ||
    selectedProductBatchIds.has(Number(order.sourceProductBatchId)));
  const selectedProductOutputOrders = orders.filter((order) =>
    (order.outputs || []).some((output) =>
      Number(output.productId || output.finishedProductId || output.product?.id) === Number(selectedProductId)));
  const selectedProductOrders = Array.from(new Map(
    [...selectedProductSourceOrders, ...selectedProductOutputOrders].map((order) => [Number(order.id), order]),
  ).values());
  const selectedProductCompletedSourceOrders = selectedProductSourceOrders.filter(
    (order) => order.status === 'COMPLETED',
  );
  const selectedProductTotalReceived = productDetailBatches
    .filter((batch) => batch.reconciliationStatus === 'VERIFIED')
    .reduce((total, batch) => total + Number(batch.totalReceivedQuantity || 0), 0);
  const selectedProductConsumedForPacking = selectedProductCompletedSourceOrders.reduce(
    (total, order) => total + Math.max(
      0,
      Number(order.consumedQuantity || 0) - Number(order.wastageQuantity || 0),
    ),
    0,
  );
  const selectedProductTotalWastage = selectedProductCompletedSourceOrders.reduce(
    (total, order) => total + Number(order.wastageQuantity || 0),
    0,
  );
  const selectedProductTotalPacked = selectedProductOutputOrders
    .filter((order) => order.status === 'COMPLETED')
    .flatMap((order) => order.outputs || [])
    .filter((output) =>
      Number(output.productId || output.finishedProductId || output.product?.id) === Number(selectedProductId))
    .reduce((total, output) => total + Number(output.quantity || 0), 0);
  const selectedProductMetrics = getProductInventoryMetrics(
    selectedProduct,
    selectedProductType,
    productDetailBatches,
  );
  const selectedProductActiveBatches = productDetailBatches.filter((batch) => {
    const activeStatus = selectedProductType === 'MERCHANDISE'
      ? String(batch.reconciliationStatus || '').toUpperCase() !== 'ARCHIVED'
      : batch.reconciliationStatus === 'VERIFIED';
    return activeStatus && getBatchAvailableQuantity(batch) > 0;
  });
  const selectedProductLinkedRawConfigurations = selectedProductConfigurations.filter(
    (configuration) => Number(configuration.finishedProductId) === Number(selectedProductId),
  );
  const selectedProductVerifiedBatches = productDetailBatches.filter((batch) =>
    batch.reconciliationStatus === 'VERIFIED');
  const selectedProductAvailableQuantity = selectedProductMetrics.availableQuantity;
  const selectedProductLatestBatch = selectedProductActiveBatches[0];
  const selectedProductLatestSourceOrder = selectedProductCompletedSourceOrders[0];
  const selectedProductDisplayStatus = productDetailLoading
    ? productStockStatus(
      selectedProduct,
      selectedProduct && productSettingById.get(Number(selectedProduct.id)),
    )
    : inventoryProductStatus(
      selectedProduct,
      selectedProduct && productSettingById.get(Number(selectedProduct.id)),
      productDetailBatches,
      selectedProductType,
    );
  const categoryNamesById = useMemo(
    () => new Map(categories.map((category) => [
      String(category.id || category._id),
      category.category || category.name || '',
    ])),
    [categories],
  );
  const brandNamesById = useMemo(
    () => new Map(brands.map((brand) => [
      String(brand.id || brand._id),
      brand.name || brand.brand || '',
    ])),
    [brands],
  );
  const categoryOptions = useMemo(
    () => categories
      .map((category) => ({
        id: category.id || category._id,
        label: category.category || category.name || '',
      }))
      .filter((category) => category.id && category.label)
      .sort((left, right) => left.label.localeCompare(right.label)),
    [categories],
  );
  const brandOptions = useMemo(
    () => brands
      .map((brand) => ({
        id: brand.id || brand._id,
        label: brand.name || brand.brand || '',
      }))
      .filter((brand) => brand.id && brand.label)
      .sort((left, right) => left.label.localeCompare(right.label)),
    [brands],
  );
  const visiblePackConfigurations = useMemo(
    () => packConfigurations.filter((configuration) =>
      showInactivePackConfigurations || configuration.isActive),
    [packConfigurations, showInactivePackConfigurations],
  );
  const activeConfigurations = useMemo(
    () => packConfigurations.filter((configuration) => configuration.isActive),
    [packConfigurations],
  );
  const rawProducts = useMemo(() => {
    const ids = new Set(activeConfigurations.map((configuration) => Number(configuration.rawMaterialProductId)));
    return products.filter((product) => ids.has(Number(product.id)));
  }, [activeConfigurations, products]);
  const rawProductOptions = useMemo(
    () => rawProducts.map(productOption),
    [rawProducts],
  );
  const rawMaterialOptions = useMemo(
    () => products
      .filter((product) => product.baseUnit === 'KG')
      .map(productOption),
    [products],
  );
  const selectedRawId = Number(configurationForm.rawMaterialProductId);
  const finishedCandidates = products.filter((product) => Number(product.id) !== selectedRawId);
  const finishedProductOptions = finishedCandidates.map((product) => ({
    ...productOption(product),
    label: `${productName(product)}${product.sku ? ` · ${product.sku}` : ''} · Stock: ${getOverallProductStock(product)}`,
  }));
  const rawQuantityKgPreview = packQuantityToKilograms(
    configurationForm.rawQuantityPerPack || 0,
    configurationForm.rawQuantityUnit,
  );
  const packConsumptionPreview = Number(configurationForm.rawQuantityPerPack) > 0
    ? `${configurationForm.rawQuantityPerPack} ${isGramPackUnit(configurationForm.rawQuantityUnit) ? 'g' : 'kg'} (${Number(rawQuantityKgPreview).toFixed(3)} KG)`
    : '—';
  const rawBatchOptions = useMemo(
    () => rawBatches.map((batch) => ({
      value: String(batch.id),
      label: stockLabel(batch),
    })),
    [rawBatches],
  );
  const setupAssociatedConfigurations = packConfigurations.filter(
    (configuration) => selectedRawId &&
      Number(configuration.rawMaterialProductId) === selectedRawId,
  );
  const setupFinishedProductIds = useMemo(
    () => [...new Set(
      packConfigurations
        .map((configuration) => Number(configuration.finishedProductId))
        .filter(Boolean),
    )],
    [packConfigurations],
  );
  useEffect(() => {
    if (activeTab !== 'products') return undefined;
    const missingIds = setupFinishedProductIds.filter((productId) =>
      !Object.prototype.hasOwnProperty.call(productBatchesById, productId));
    if (!missingIds.length) return undefined;

    let active = true;
    Promise.all(missingIds.map(async (productId) => {
      try {
        return { productId, batches: unwrapList(await fetchProductBatchesAPI(productId)) };
      } catch (requestError) {
        return {
          productId,
          error: typeof requestError === 'string' ? requestError : requestError.message,
        };
      }
    })).then((results) => {
      if (!active) return;
      const loaded = {};
      const requestError = results.find((result) => result.error)?.error;
      results.forEach((result) => {
        loaded[result.productId] = result.batches || null;
      });
      setProductBatchesById((current) => ({ ...current, ...loaded }));
      if (requestError) setError(requestError);
    });
    return () => { active = false; };
  }, [activeTab, setupFinishedProductIds, productBatchesById]);
  const selectedRawConfigurations = activeConfigurations.filter(
    (configuration) => Number(configuration.rawMaterialProductId) === Number(packingForm.rawMaterialProductId),
  );
  const outputConfigurations = selectedRawConfigurations.filter(
    (configuration) => !excludedOutputProductIds.includes(Number(configuration.finishedProductId)),
  );
  const addableOutputConfigurations = selectedRawConfigurations.filter(
    (configuration) => excludedOutputProductIds.includes(Number(configuration.finishedProductId)),
  );
  const outputProductOptions = addableOutputConfigurations.map((configuration) => {
    const product = configuration.finishedProduct ||
      productById.get(Number(configuration.finishedProductId));
    return {
      value: String(configuration.finishedProductId),
      label: `${productName(product)}${product?.sku ? ` · ${product.sku}` : ''}`,
    };
  });
  const selectedSourceBatch = rawBatches.find(
    (batch) => Number(batch.id) === Number(packingForm.sourceProductBatchId),
  );
  const selectedRawProduct = productById.get(Number(packingForm.rawMaterialProductId));
  const rawSalePricePerKilogram = [
    selectedSourceBatch?.salePrice,
    selectedSourceBatch?.sellingPrice,
    selectedRawProduct?.salesPrice,
    selectedRawProduct?.sellingPrice,
  ].find((price) =>
    price !== null &&
    price !== undefined &&
    price !== '' &&
    Number.isFinite(Number(price)),
  );
  const suggestedPackSalePrice = (configuration) =>
    calculatePackSellingPrice(
      rawSalePricePerKilogram,
      configuration.rawQuantityPerPack,
    );
  const plannedMaterialQuantity = outputConfigurations.reduce((total, configuration) => {
    const quantity = Number(outputValues[configuration.finishedProductId]?.quantity || 0);
    return total + quantity * Number(configuration.rawQuantityPerPack || 0);
  }, 0);
  const plannedOutputQuantity = outputConfigurations.reduce(
    (total, configuration) =>
      total + Number(outputValues[configuration.finishedProductId]?.quantity || 0),
    0,
  );
  const plannedWastageQuantity = packQuantityToKilograms(
    packingForm.wastageQuantity || 0,
    packingForm.wastageUnit,
  );
  const sourceBatchRemaining = Number(selectedSourceBatch?.availableQuantity || 0) -
    plannedMaterialQuantity - plannedWastageQuantity;
  const plannedOutputByUnit = outputConfigurations.reduce((totals, configuration) => {
    const product = configuration.finishedProduct ||
      productById.get(Number(configuration.finishedProductId));
    const unit = product?.baseUnit || 'PCS';
    totals[unit] = (totals[unit] || 0) +
      Number(outputValues[configuration.finishedProductId]?.quantity || 0);
    return totals;
  }, {});
  const plannedOutputSummary = Object.entries(plannedOutputByUnit)
    .filter(([, quantity]) => quantity > 0)
    .map(([unit, quantity]) => formatQuantity(quantity, unit))
    .join(' · ') || '0';
  const packingUtilization = Number(selectedSourceBatch?.availableQuantity || 0) > 0
    ? Math.max(0, Math.min(100, (
      (plannedMaterialQuantity + plannedWastageQuantity) /
      Number(selectedSourceBatch.availableQuantity)
    ) * 100))
    : 0;

  useEffect(() => {
    let active = true;
    const loadBatches = async () => {
      const sourceProductId = Number(
        rawProducts.find((product) => Number(product.id) === Number(packingForm.rawMaterialProductId))?.id
      );
      if (!sourceProductId) {
        setRawBatches([]);
        setPackingForm((current) => ({ ...current, sourceProductBatchId: '' }));
        return;
      }
      setBatchLoading(true);
      try {
        const result = await fetchProductBatchesAPI(sourceProductId, { availableOnly: true });
        const batches = unwrapList(result).filter((batch) =>
          batch.reconciliationStatus === 'VERIFIED' &&
          Number(batch.availableQuantity || 0) > 0
        );
        if (active) {
          setRawBatches(batches);
          setPackingForm((current) => ({ ...current, sourceProductBatchId: '' }));
        }
      } catch (requestError) {
        if (active) {
          setRawBatches([]);
          setError(requestError.message || 'Failed to load verified raw-material batches');
        }
      } finally {
        if (active) setBatchLoading(false);
      }
    };
    loadBatches();
    return () => { active = false; };
  }, [packingForm.rawMaterialProductId, rawProducts]);

  const handleSaveConfiguration = async (event) => {
    event.preventDefault();
    if (!configurationForm.rawMaterialProductId || !configurationForm.finishedProductId) {
      setError('Choose both a raw material and its finished product.');
      return;
    }
    if (Number(configurationForm.rawMaterialProductId) === Number(configurationForm.finishedProductId)) {
      setError('A product cannot be linked to itself as its raw material.');
      return;
    }
    const rawQuantityKg = packQuantityToKilograms(
      configurationForm.rawQuantityPerPack,
      configurationForm.rawQuantityUnit,
    );
    if (!Number.isFinite(rawQuantityKg) || rawQuantityKg <= 0 ||
      Math.abs(rawQuantityKg - Number(rawQuantityKg.toFixed(3))) > 1e-9) {
      setError('Enter a positive quantity that converts to no more than three decimal places in KG.');
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await saveProductPackConfigurationAPI({
        rawMaterialProductId: Number(configurationForm.rawMaterialProductId),
        finishedProductId: Number(configurationForm.finishedProductId),
        rawQuantityPerPack: Number(rawQuantityKg.toFixed(3)),
        isActive: configurationForm.isActive,
      });
      const finishedProductId = Number(configurationForm.finishedProductId);
      const setting = productSettingById.get(finishedProductId);
      const product = productById.get(finishedProductId);
      await saveCompanyProductSettingsAPI(finishedProductId, {
        inventoryType: configurationForm.inventoryType || 'FINISHED_GOOD',
        allowDirectSale: configurationForm.inventoryType === 'RAW_MATERIAL'
          ? false
          : Boolean(configurationForm.allowDirectSale),
        isActive: Boolean(setting?.isActive ?? product?.inventoryActive ?? true),
      });
      setConfigurationForm(emptyPackConfigurationForm);
      setEditingConfigurationId(null);
      setNotice(editingConfigurationId ? 'Pack configuration updated.' : 'Pack configuration saved.');
      await Promise.all([reload(), refreshProducts()]);
    } catch (requestError) {
      setError(typeof requestError === 'string' ? requestError : requestError.message);
    } finally {
      setSaving(false);
    }
  };
  const startEditingConfiguration = (configuration) => {
    const rawQuantityKg = Number(configuration.rawQuantityPerPack);
    const rawQuantityUnit = rawQuantityKg < 1 ? 'GRAM' : 'KG';
    const finishedProductId = Number(configuration.finishedProductId);
    const setting = productSettingById.get(finishedProductId);
    const product = productById.get(finishedProductId) || configuration.finishedProduct;
    setConfigurationForm({
      rawMaterialProductId: String(configuration.rawMaterialProductId),
      finishedProductId: String(finishedProductId),
      rawQuantityPerPack: String(convertPackQuantity(rawQuantityKg, 'KG', rawQuantityUnit)),
      rawQuantityUnit,
      inventoryType: setting?.inventoryType || 'FINISHED_GOOD',
      allowDirectSale: Boolean(setting?.allowDirectSale ?? product?.allowDirectSale ?? true),
      isActive: Boolean(configuration.isActive),
    });
    setEditingConfigurationId(configuration.id);
    setError('');
    setNotice('');
  };
  const changeConfigurationUnit = (rawQuantityUnit) => {
    setConfigurationForm((current) => {
      if (current.rawQuantityPerPack === '') {
        return { ...current, rawQuantityUnit };
      }
      return {
        ...current,
        rawQuantityPerPack: String(convertPackQuantity(
          current.rawQuantityPerPack,
          current.rawQuantityUnit,
          rawQuantityUnit,
        )),
        rawQuantityUnit,
      };
    });
  };
  const handleRemovePackConfiguration = async (configuration) => {
    const finishedProduct = configuration.finishedProduct ||
      productById.get(Number(configuration.finishedProductId));
    if (!window.confirm(
      `Remove the raw-material link for ${productName(finishedProduct)}? The product and its stock will not be deleted.`,
    )) {
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await saveProductPackConfigurationAPI({
        rawMaterialProductId: Number(configuration.rawMaterialProductId),
        finishedProductId: Number(configuration.finishedProductId),
        rawQuantityPerPack: Number(configuration.rawQuantityPerPack),
        isActive: false,
      });
      await restoreFinishedProductSettings(configuration.finishedProductId);
      if (Number(editingConfigurationId) === Number(configuration.id)) {
        setConfigurationForm(emptyPackConfigurationForm);
        setEditingConfigurationId(null);
      }
      setNotice(`The pack link for ${productName(finishedProduct)} was removed. The product and its stock remain unchanged.`);
      await reload();
    } catch (requestError) {
      setError(typeof requestError === 'string' ? requestError : requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const handleCompletePacking = async (event) => {
    event.preventDefault();
    if (!packingForm.rawMaterialProductId) {
      setError('Choose a raw material before selecting its source batch.');
      return;
    }
    const sourceBatch = rawBatches.find(
      (batch) => Number(batch.id) === Number(packingForm.sourceProductBatchId)
    );
    if (!sourceBatch) {
      setError('Choose a verified source batch.');
      return;
    }
    if (plannedMaterialQuantity + plannedWastageQuantity >
      Number(sourceBatch.availableQuantity || 0) + 0.000001) {
      setError('The selected source batch does not have enough available stock for these outputs and wastage.');
      return;
    }
    const outputRows = outputConfigurations.map((configuration) => {
      const values = outputValues[configuration.finishedProductId] || {};
      const quantity = Number(values.quantity || 0);
      const product = configuration.finishedProduct ||
        productById.get(Number(configuration.finishedProductId));
      const configuredSalePrice = values.salePrice === undefined
        ? suggestedPackSalePrice(configuration) ??
          product?.salesPrice ??
          product?.sellingPrice
        : values.salePrice;
      const salePrice = configuredSalePrice === ''
        ? NaN
        : Number(configuredSalePrice);
      return { configuration, values, quantity, product, salePrice };
    });
    const invalidPrice = outputRows.find(({ quantity, salePrice }) =>
      quantity > 0 && (!Number.isFinite(salePrice) || salePrice < 0),
    );
    if (invalidPrice) {
      setError(`Enter a valid selling price for ${productName(invalidPrice.product)}.`);
      return;
    }
    const outputs = outputRows
      .filter(({ quantity }) => quantity > 0)
      .map(({ configuration, values, quantity, product, salePrice }) => {
        return {
          finishedProductId: Number(configuration.finishedProductId),
          quantity,
          quantityUnit: product?.baseUnit || 'PCS',
          batchNumber: String(values.batchNumber || '').trim() ||
            `PK-${Date.now()}-${configuration.finishedProductId}`,
          mfgDate: values.mfgDate || packingForm.productionDate,
          expiryDate: values.expiryDate || null,
          mrp: values.mrp === '' ? undefined : Number(values.mrp),
          salePrice,
        };
      });
    if (!outputs.length) {
      setError('Enter an output quantity for at least one finished SKU.');
      return;
    }
    if (!window.crypto?.randomUUID) {
      setError('This browser does not support secure idempotency keys. Update the browser and retry.');
      return;
    }

    setSaving(true);
    setError('');
    setNotice('');
    try {
      await completePackingOrderAPI({
        sourceProductBatchId: Number(sourceBatch.id),
        idempotencyKey: window.crypto.randomUUID(),
        wastageQuantity: plannedWastageQuantity,
        wastageUnit: 'KG',
        productionDate: packingForm.productionDate,
        notes: packingForm.notes,
        outputs,
      });
      setPackingForm((current) => ({
        ...current,
        sourceProductBatchId: '',
        wastageQuantity: '0',
        notes: '',
      }));
      setOutputValues({});
      setExcludedOutputProductIds([]);
      setNotice('Packing completed; raw and finished batch stock has been refreshed.');
      setProductBatchesById((current) => {
        const next = { ...current };
        delete next[Number(packingForm.rawMaterialProductId)];
        selectedRawConfigurations.forEach((configuration) => {
          delete next[Number(configuration.finishedProductId)];
        });
        return next;
      });
      await Promise.all([reload(), refreshProducts()]);
      setProductDetailRefresh((value) => value + 1);
    } catch (requestError) {
      setError(typeof requestError === 'string' ? requestError : requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const handleCancelOrder = async (order) => {
    if (!window.confirm(`Cancel ${order.packingNumber}? This is allowed only if none of its finished stock has been consumed.`)) {
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await cancelPackingOrderAPI(order.id, { reason: 'Cancelled from inventory hub' });
      setNotice(`${order.packingNumber} was reversed.`);
      await Promise.all([reload(), refreshProducts()]);
      setProductDetailRefresh((value) => value + 1);
    } catch (requestError) {
      setError(typeof requestError === 'string' ? requestError : requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const setOutputValue = (productId, field, value) => {
    setOutputValues((current) => ({
      ...current,
      [productId]: { ...current[productId], [field]: value },
    }));
  };
  const navigateInventorySection = (section) => {
    setActiveTab(section);
    setSearch('');
    setSelectedProductId(null);
    setError('');
    setNotice('');
  };
  const startPackingForSelectedProduct = () => {
    const rawConfiguration = selectedProductLinkedRawConfigurations.find(
      (configuration) => configuration.isActive,
    );
    const rawMaterialProductId = selectedProductType === 'RAW_MATERIAL'
      ? selectedProduct?.id
      : rawConfiguration?.rawMaterialProductId;
    if (!rawMaterialProductId) return;
    setPackingForm((current) => ({
      ...current,
      rawMaterialProductId: String(rawMaterialProductId),
      sourceProductBatchId: '',
    }));
    setOutputValues({});
    setExcludedOutputProductIds([]);
    setShowAddOutputProduct(false);
    setActiveTab('packing');
    setSelectedProductId(null);
  };
  const restoreFinishedProductSettings = async (finishedProductId) => {
    const setting = productSettingById.get(Number(finishedProductId));
    const product = productById.get(Number(finishedProductId));
    await saveCompanyProductSettingsAPI(finishedProductId, {
      inventoryType: setting?.inventoryType || 'FINISHED_GOOD',
      allowDirectSale: Boolean(setting?.allowDirectSale ?? product?.allowDirectSale ?? true),
      isActive: Boolean(setting?.isActive ?? product?.inventoryActive ?? true),
    });
  };
  const sectionActions = (
    <>
      <button
        type="button"
        onClick={() => navigateInventorySection('products')}
        style={{ ...buttonStyle, minHeight: 40, padding: '9px 14px', background: '#087443', fontSize: 14 }}
      >
        <FiPlus size={15} style={{ marginRight: 7, verticalAlign: 'middle', display: 'inline-block' }} />
        Product Setup
      </button>
      <button
        type="button"
        onClick={() => navigateInventorySection('history')}
        style={{ ...buttonStyle, minHeight: 40, padding: '9px 14px', background: '#fff', color: '#334155', border: '1px solid #cbd5e1', fontSize: 14 }}
      >
        Packing History
      </button>
    </>
  );

  return (
    <main style={{ maxWidth: 1440, margin: '0 auto', padding: '8px 0 32px', color: '#172033' }}>
      {activeTab === 'management' && selectedProduct ? (
        <header style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 16,
          marginBottom: 16,
          padding: '2px 4px',
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <h1 style={{ margin: 0, color: '#111827', fontSize: 22 }}>{productName(selectedProduct)}</h1>
              <span style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '3px 8px',
                borderRadius: 5,
                color: selectedProductDisplayStatus === 'AVAILABLE' ? '#166534'
                  : selectedProductDisplayStatus === 'LOW_STOCK' ? '#b45309' : '#b91c1c',
                background: selectedProductDisplayStatus === 'AVAILABLE' ? '#dcfce7'
                  : selectedProductDisplayStatus === 'LOW_STOCK' ? '#fef3c7' : '#fee2e2',
                fontSize: 12,
                fontWeight: 700,
              }}>
                {selectedProductDisplayStatus === 'AVAILABLE'
                  ? <FiCheckCircle size={10} />
                  : <FiAlertTriangle size={10} />}
                {selectedProductDisplayStatus === 'AVAILABLE' ? 'Available'
                  : selectedProductDisplayStatus === 'LOW_STOCK' ? 'Low Stock'
                    : selectedProductDisplayStatus === 'EXPIRING_SOON' ? 'Expiring Soon'
                      : selectedProductDisplayStatus === 'INACTIVE' ? 'Inactive' : 'Out of stock'}
              </span>
            </div>
            <p style={{ margin: '5px 0 0', color: '#475569', fontSize: 13 }}>
              Product Type: {selectedProductType === 'RAW_MATERIAL'
                ? 'Raw Material'
                : selectedProductType === 'FINISHED_GOOD' ? 'Finished Product' : 'Merchandise'}
              {' · '}{selectedProductType === 'FINISHED_GOOD' && selectedProductLinkedRawConfigurations[0]
                ? `Pack Size: ${formatPackSize(selectedProductLinkedRawConfigurations[0].rawQuantityPerPack)}`
                : ''}
              {' · '}SKU: {selectedProduct.sku || '—'}
              {' · '}{selectedProductType === 'RAW_MATERIAL' ? 'Unit' : 'Source'}:{' '}
              {selectedProductType === 'RAW_MATERIAL'
                ? selectedProduct.baseUnit || 'KG'
                : selectedProductLinkedRawConfigurations[0]
                  ? productName(selectedProductLinkedRawConfigurations[0].rawMaterialProduct ||
                    productById.get(Number(selectedProductLinkedRawConfigurations[0].rawMaterialProductId)))
                  : '—'}
            </p>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, alignItems: 'center' }}>
            {selectedProductType === 'FINISHED_GOOD' && (
              <div style={{
                display: 'flex',
                gap: 12,
                padding: '6px 10px',
                border: '1px solid #e0e5eb',
                borderRadius: 6,
                background: '#fff',
              }}>
                {[
                  ['Default MRP', formatCurrency(selectedProduct.MRP)],
                  ['Selling Price', formatCurrency(selectedProduct.salesPrice)],
                  ['GST Rate', `${Number(selectedProduct.taxRate || 0)}%`],
                ].map(([label, value]) => (
                  <div key={label} style={{ minWidth: 48 }}>
                    <span style={{ display: 'block', color: '#677487', fontSize: 10 }}>{label}</span>
                    <strong style={{ display: 'block', marginTop: 3, color: '#1e293b', fontSize: 12 }}>{value}</strong>
                  </div>
                ))}
              </div>
            )}
            {(selectedProductType === 'RAW_MATERIAL' ||
              selectedProductLinkedRawConfigurations.some((configuration) => configuration.isActive)) && (
              <button
                type="button"
                onClick={startPackingForSelectedProduct}
                style={{ ...buttonStyle, minHeight: 34, padding: '7px 12px', borderRadius: 6, background: '#087443', fontSize: 13 }}
              >
                <FiPackage size={12} style={{ marginRight: 6, verticalAlign: 'middle' }} />
                {selectedProductType === 'RAW_MATERIAL' ? 'Create Packing' : 'Pack New Batch'}
              </button>
            )}
            {sectionActions}
          </div>
        </header>
      ) : activeTab === 'packing' ? (
        <header style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 14,
          marginBottom: 14,
          padding: '2px 4px',
        }}>
          <div>
            <h1 style={{ margin: 0, color: '#111827', fontSize: 22 }}>Create Packing</h1>
            <p style={{ margin: '5px 0 0', color: '#64748b', fontSize: 14 }}>
              Convert raw materials into finished saleable products.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigateInventorySection('management')}
            style={{ ...buttonStyle, minHeight: 40, padding: '9px 14px', background: '#fff', color: '#334155', border: '1px solid #cbd5e1', fontSize: 14 }}
          >
            Back to Inventory
          </button>
        </header>
      ) : activeTab === 'products' ? (
        <header style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 14,
          marginBottom: 18,
          padding: '2px 4px',
        }}>
          <div>
            <h1 style={{ margin: 0, color: '#111827', fontSize: 18 }}>Product Setup</h1>
            <p style={{ margin: '3px 0 0', color: '#64748b', fontSize: 12 }}>
              Configure raw materials, finished products, and packing relationships.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigateInventorySection('management')}
            style={{ ...buttonStyle, minHeight: 32, padding: '6px 10px', background: '#fff', color: '#334155', border: '1px solid #cbd5e1', fontSize: 12 }}
          >
            <FiArrowLeft size={12} style={{ marginRight: 6, verticalAlign: 'middle' }} />
            Back to Inventory
          </button>
        </header>
      ) : (
        <header style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 14,
          marginBottom: 18,
          padding: '2px 4px',
        }}>
          <div>
            <h1 style={{ margin: 0, color: '#111827', fontSize: 22 }}>Inventory Management</h1>
            <p style={{ margin: '5px 0 0', color: '#64748b', fontSize: 13 }}>
              Monitor raw materials, finished products, batches, and packing operations.
            </p>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 9, alignItems: 'center' }}>
            <button
              type="button"
              onClick={() => {
                setPackingForm((current) => ({ ...current, sourceProductBatchId: '' }));
                setActiveTab('packing');
                setSelectedProductId(null);
              }}
              style={{ ...buttonStyle, minHeight: 40, padding: '9px 14px', background: '#087443', fontSize: 14 }}
            >
              <FiPackage size={15} style={{ marginRight: 7, verticalAlign: 'middle', display: 'inline-block' }} />
              Create Packing
            </button>
            {sectionActions}
          </div>
        </header>
      )}

      {error && <div role="alert" style={{ ...cardStyle, color: '#b91c1c', marginBottom: 14 }}>{error}</div>}
      {notice && <div role="status" style={{ ...cardStyle, color: '#166534', marginBottom: 14 }}>{notice}</div>}

      {activeTab === 'management' && !selectedProduct && (
        <div style={{ display: 'grid', gap: 14 }}>
          <section
            aria-label="Inventory summary"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(132px, 1fr))',
              gap: 9,
            }}
          >
            {[
              {
                label: 'Total Products',
                value: inventoryCounts.all,
                detail: `${inventoryCounts.raw} raw · ${inventoryCounts.finished} finished`,
                icon: <FiBox />,
                accent: '#475569',
              },
              {
                label: 'Raw Material Stock',
                value: formatQuantity(inventoryCounts.rawStock, 'KG'),
                detail: 'Product stock total',
                icon: <FiDroplet />,
                accent: '#2563eb',
              },
              {
                label: 'Finished Products Stock',
                value: finishedStockLoading
                  ? 'Loading…'
                  : formatQuantity(inventoryCounts.finishedStock, 'PCS'),
                detail: 'Overall finished-product stock',
                icon: <FiPackage />,
                accent: '#16a34a',
              },
              {
                label: 'Low Stock Products',
                value: inventoryCounts.lowStock,
                detail: 'Reorder needed',
                icon: <FiAlertTriangle />,
                accent: '#d97706',
              },
              {
                label: 'Expiring Batches',
                value: expiringBatchCount,
                detail: 'Within 30 days',
                icon: <FiCalendar />,
                accent: '#dc2626',
              },
            ].map(({ label, value, detail, icon, accent }) => (
              <article
                key={label}
                style={{
                  ...cardStyle,
                  position: 'relative',
                  minHeight: 66,
                  borderRadius: 8,
                  padding: '10px 12px',
                }}
              >
                <span style={{ position: 'absolute', top: 10, right: 11, color: accent, fontSize: 14 }}>{icon}</span>
                <p style={{ margin: 0, color: '#536174', fontSize: 12, fontWeight: 600 }}>{label}</p>
                <strong style={{ display: 'block', marginTop: 8, color: accent, fontSize: 18, lineHeight: 1.1 }}>
                  {value}
                </strong>
                <span style={{ display: 'block', marginTop: 5, color: '#748094', fontSize: 11 }}>{detail}</span>
              </article>
            ))}
          </section>

          <section style={{ ...cardStyle, display: 'grid', gap: 0, padding: 0, borderRadius: 8, overflow: 'visible' }}>
            <div role="group" aria-label="Filter products by type" style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 8,
              padding: '0 10px',
              borderBottom: '1px solid #e4e8ed',
            }}>
              {[
                ['ALL', 'All products', inventoryCounts.all],
                ['RAW_MATERIAL', 'Raw materials', inventoryCounts.raw],
                ['FINISHED_GOOD', 'Finished products', inventoryCounts.finished],
              ].map(([type, label, count]) => (
                <button
                  type="button"
                  aria-pressed={productFilters.type === type}
                  key={type}
                  onClick={() => {
                    setProductFilters((current) => ({ ...current, type }));
                    setProductPage(1);
                  }}
                  style={{
                      minHeight: 32,
                      padding: '8px 4px',
                    border: 0,
                      borderBottom: productFilters.type === type ? '2px solid #16804a' : '2px solid transparent',
                    background: 'transparent',
                      color: productFilters.type === type ? '#16804a' : '#526071',
                      fontSize: 12,
                      fontWeight: productFilters.type === type ? 700 : 500,
                    cursor: 'pointer',
                  }}
                >
                    {label} <span style={{ color: '#788596' }}>({count})</span>
                </button>
              ))}
            </div>
            <div style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 8,
                padding: '9px 10px',
                borderBottom: '1px solid #e4e8ed',
                background: '#fbfcfd',
            }}>
                <label style={{ position: 'relative', flex: '1 1 210px', minWidth: 180 }}>
                  <FiSearch size={12} style={{ position: 'absolute', left: 9, top: 8, color: '#7b8795' }} />
                  <input
                    type="search"
                    aria-label="Search by product name, SKU, or barcode"
                    placeholder="Search by product name, SKU, or barcode..."
                    value={productSearch}
                    onChange={(event) => {
                      setProductSearch(event.target.value);
                      setProductPage(1);
                    }}
                    style={{ ...compactInputStyle, width: '100%', paddingLeft: 26 }}
                  />
                </label>
                <div style={{ width: 110 }}>
                  <SearchableOptionSelect
                    ariaLabel="Filter products by type"
                    placeholder="All Types"
                    searchPlaceholder="Search types..."
                    emptyMessage="No matching types."
                    value={productFilters.type}
                    onChange={(value) => {
                      setProductFilters((current) => ({ ...current, type: value }));
                      setProductPage(1);
                    }}
                    options={[
                      { value: 'ALL', label: 'All Types' },
                      { value: 'RAW_MATERIAL', label: 'Raw Material' },
                      { value: 'FINISHED_GOOD', label: 'Finished Product' },
                    ]}
                    style={compactInputStyle}
                  />
                </div>
                <div style={{ width: 110 }}>
                  <SearchableOptionSelect
                    ariaLabel="Filter products by status"
                    placeholder="All Statuses"
                    searchPlaceholder="Search statuses..."
                    emptyMessage="No matching statuses."
                    value={productFilters.status}
                    onChange={(value) => {
                      setProductFilters((current) => ({ ...current, status: value }));
                      setProductPage(1);
                    }}
                    options={[
                      { value: 'ALL', label: 'All Statuses' },
                      ...productStatusFilterOptions.filter((option) => option.value !== 'ALL'),
                    ]}
                    style={compactInputStyle}
                  />
                </div>
                <div style={{ width: 132 }}>
                  <SearchableOptionSelect
                    ariaLabel="Filter products by category"
                    placeholder="All Categories"
                    searchPlaceholder="Search categories..."
                    emptyMessage="No matching categories."
                    value={productFilters.categoryId}
                    onChange={(value) => {
                      setProductFilters((current) => ({ ...current, categoryId: value }));
                      setProductPage(1);
                    }}
                    options={[
                      { value: '', label: 'All Categories' },
                      ...categoryOptions.map((category) => ({
                        value: String(category.id),
                        label: category.label,
                      })),
                    ]}
                    style={compactInputStyle}
                  />
                </div>
                <div style={{ width: 110 }}>
                  <SearchableOptionSelect
                    ariaLabel="Filter products by brand"
                    placeholder="All Brands"
                    searchPlaceholder="Search brands..."
                    emptyMessage="No matching brands."
                    value={productFilters.brandId}
                    onChange={(value) => {
                      setProductFilters((current) => ({ ...current, brandId: value }));
                      setProductPage(1);
                    }}
                    options={[
                      { value: '', label: 'All Brands' },
                      ...brandOptions.map((brand) => ({
                        value: String(brand.id),
                        label: brand.label,
                      })),
                    ]}
                    style={compactInputStyle}
                  />
                </div>
                <button
                  type="button"
                  title="Reset filters"
                  aria-label="Reset product filters"
                  onClick={() => {
                    setProductSearch('');
                    setProductFilters({ type: 'ALL', status: 'ALL', categoryId: '', brandId: '' });
                    setProductPage(1);
                  }}
                  style={{ ...compactInputStyle, width: 30, padding: 0, cursor: 'pointer', color: '#526071' }}
                >
                  ↻
                </button>
            </div>
            <div style={{ overflowX: 'auto' }}>
                <table style={{ ...tableStyle, minWidth: 920, borderSpacing: 0 }}>
                <thead>
                  <tr>
                      {['Product', 'SKU / Barcode', 'Product Type', 'Pack Size', 'Available Stock', 'Stock Unit', 'Active Batches', 'Stock Status'].map((heading) => (
                        <th key={heading} style={{ ...cellStyle, padding: '8px 9px', color: '#5d6877', fontSize: 11, fontWeight: 600, background: '#f7f8fa' }}>
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pageProducts.map((product) => {
                    const productId = Number(product.id);
                    const type = inventoryProductType(product);
                    const batches = productBatchesById[productId];
                    const metrics = getProductInventoryMetrics(
                      product,
                      type,
                      batches,
                    );
                    const status = inventoryProductStatus(
                      product,
                      productSettingById.get(productId),
                      batches,
                      type,
                    );
                    const statusLabels = {
                      AVAILABLE: ['Available', '#166534', '#dcfce7'],
                      LOW_STOCK: ['Low stock', '#92400e', '#fef3c7'],
                      OUT_OF_STOCK: ['Out of stock', '#b91c1c', '#fee2e2'],
                      EXPIRING_SOON: ['Expiring Soon', '#b91c1c', '#fee2e2'],
                      INACTIVE: ['Inactive', '#475569', '#e2e8f0'],
                    };
                    const [statusLabel, statusColor, statusBackground] = statusLabels[status];
                    const finishedConfiguration = packConfigurations.find((configuration) =>
                      Number(configuration.finishedProductId) === productId);
                    const category = categoryNamesById.get(String(product.categoryId)) || 'Uncategorized';
                    return (
                      <tr key={product.id}>
                        <td style={{ ...cellStyle, padding: '9px 9px' }}>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedProductId(productId);
                              setProductDetailTab('overview');
                              setError('');
                            }}
                            style={{
                              display: 'block',
                              padding: 0,
                              border: 0,
                              background: 'transparent',
                              color: '#087443',
                              textAlign: 'left',
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            {productName(product)}
                          </button>
                          <span style={{ display: 'block', marginTop: 3, color: '#788596', fontSize: 11 }}>
                            {category}
                          </span>
                        </td>
                        <td style={{ ...cellStyle, padding: '9px 9px', fontSize: 11 }}>
                          <span style={{ display: 'block', color: '#087443', fontWeight: 600 }}>{product.sku || '—'}</span>
                          <span style={{ display: 'block', marginTop: 3, color: '#788596' }}>{product.barcode || '—'}</span>
                        </td>
                        <td style={{ ...cellStyle, padding: '9px 9px' }}>
                          <span style={{
                            display: 'inline-block',
                            padding: '3px 6px',
                            borderRadius: 4,
                            color: type === 'RAW_MATERIAL' ? '#2563eb' : '#596579',
                            background: type === 'RAW_MATERIAL' ? '#e5f0ff' : '#edf0f3',
                            fontSize: 11,
                            fontWeight: 700,
                          }}>
                            {type === 'RAW_MATERIAL'
                              ? 'Raw material'
                              : type === 'FINISHED_GOOD' ? 'Finished product' : 'Merchandise'}
                          </span>
                        </td>
                        <td style={{ ...cellStyle, padding: '9px 9px', fontSize: 11 }}>
                          {finishedConfiguration
                            ? formatPackSize(finishedConfiguration.rawQuantityPerPack)
                            : '—'}
                        </td>
                        <td style={{ ...cellStyle, padding: '9px 9px', textAlign: 'right', fontSize: 12, fontWeight: 700 }}>
                          {formatQuantity(metrics.availableQuantity, '')}
                        </td>
                        <td style={{ ...cellStyle, padding: '9px 9px', fontSize: 11 }}>{product.baseUnit || 'PCS'}</td>
                        <td style={{ ...cellStyle, padding: '9px 9px', textAlign: 'center', fontSize: 11 }}>
                          {Array.isArray(batches) ? (
                            <span style={{
                              display: 'inline-grid',
                              placeItems: 'center',
                              width: 18,
                              height: 18,
                              borderRadius: '50%',
                              background: '#edf0f3',
                              color: '#475569',
                              fontWeight: 700,
                            }}>
                              {metrics.activeBatchCount}
                            </span>
                          ) : '…'}
                        </td>
                        <td style={{ ...cellStyle, padding: '9px 9px' }}>
                          <span style={{
                            display: 'inline-block',
                            padding: '3px 6px',
                            borderRadius: 4,
                            color: statusColor,
                            background: statusBackground,
                            fontSize: 11,
                            fontWeight: 700,
                          }}>
                            {statusLabel}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {!loading && !pageProducts.length && (
                    <tr><td style={{ ...cellStyle, color: '#64748b' }} colSpan="8">No products match these filters.</td></tr>
                  )}
                  {loading && (
                    <tr><td style={{ ...cellStyle, color: '#64748b' }} colSpan="8">Loading inventory…</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <div style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
              color: '#64748b',
              fontSize: 11,
              padding: '7px 10px',
              borderTop: '1px solid #e4e8ed',
              background: '#fafbfc',
            }}>
              <span>
                Showing {filteredProducts.length ? (productPage - 1) * productPageSize + 1 : 0}–
                {Math.min(productPage * productPageSize, filteredProducts.length)} of {filteredProducts.length} products
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setProductPage((page) => Math.max(1, page - 1))}
                  disabled={productPage <= 1}
                  style={{ ...compactInputStyle, minHeight: 24, padding: '3px 8px', cursor: 'pointer', color: '#334155' }}
                >
                  Previous
                </button>
                <span>Page {productPage} of {productPageCount}</span>
                <button
                  type="button"
                  onClick={() => setProductPage((page) => Math.min(productPageCount, page + 1))}
                  disabled={productPage >= productPageCount}
                  style={{ ...compactInputStyle, minHeight: 24, padding: '3px 8px', cursor: 'pointer', color: '#334155' }}
                >
                  Next
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {activeTab === 'management' && selectedProduct && (
        <section style={{ display: 'grid', gap: 10 }}>
          <button
            type="button"
            onClick={() => setSelectedProductId(null)}
            style={{ justifySelf: 'start', padding: '0 4px', border: 0, background: 'transparent', color: '#087443', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
          >
            ‹ Inventory Management
          </button>
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
            gap: 9,
          }}>
            {(selectedProductType === 'RAW_MATERIAL'
              ? [
                ['Total Purchased', formatQuantity(selectedProductTotalReceived, 'KG'), '#1f2937'],
                ['Available Stock', formatQuantity(selectedProductAvailableQuantity, 'KG'), '#16804a'],
                ['Consumed for Packing', formatQuantity(selectedProductConsumedForPacking, 'KG'), '#1f2937'],
                ['Total Wastage', formatQuantity(selectedProductTotalWastage, 'KG'), '#1f2937'],
                ['Active Batches', selectedProductActiveBatches.length, '#1f2937'],
              ]
              : [
                ['Total Packed', formatQuantity(selectedProductTotalPacked, selectedProduct.baseUnit || 'PCS'), '#1f2937'],
                ['Available Stock', formatQuantity(selectedProductAvailableQuantity, selectedProduct.baseUnit || 'PCS'), '#16804a'],
                ['Packing Runs', selectedProductOutputOrders.filter((order) => order.status === 'COMPLETED').length, '#1f2937'],
                ['Active Batches', selectedProductActiveBatches.length, '#1f2937'],
                ['Pack Size', selectedProductLinkedRawConfigurations[0]
                  ? formatPackSize(selectedProductLinkedRawConfigurations[0].rawQuantityPerPack)
                  : '—', '#1f2937'],
              ]).map(([label, value, color]) => (
              <article
                key={label}
                style={{ ...cardStyle, minHeight: 56, borderRadius: 8, padding: '10px 12px' }}
              >
                <p style={{ margin: 0, color: '#536174', fontSize: 11 }}>{label}</p>
                <strong style={{ display: 'block', marginTop: 6, color, fontSize: 17, lineHeight: 1.1 }}>
                  {value}
                </strong>
                {label === 'Available Stock' && (
                  <span style={{ display: 'block', marginTop: 4, color: '#778395', fontSize: 10 }}>
                    {selectedProductActiveBatches.length} active batches
                  </span>
                )}
              </article>
            ))}
          </div>

          <section style={{ ...cardStyle, padding: 0, borderRadius: 8, overflow: 'hidden' }}>
            <nav aria-label="Product detail sections" style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 7,
              padding: '0 10px',
              borderBottom: '1px solid #e4e8ed',
            }}>
              {[
                ['overview', 'Overview'],
                ['batches', `Batches (${productDetailBatches.length})`],
                ['packing', `Packing History (${selectedProductOrders.length})`],
                ['linked', `Linked Products (${selectedProductConfigurations.length})`],
              ].map(([key, label]) => (
                <button
                  type="button"
                  key={key}
                  onClick={() => setProductDetailTab(key)}
                  style={{
                    minHeight: 31,
                    padding: '8px 4px',
                    border: 0,
                    borderBottom: productDetailTab === key ? '2px solid #16804a' : '2px solid transparent',
                    background: 'transparent',
                    color: productDetailTab === key ? '#16804a' : '#4b596a',
                    fontSize: 11,
                    fontWeight: productDetailTab === key ? 700 : 500,
                    cursor: 'pointer',
                  }}
                >
                  {label}
                </button>
              ))}
            </nav>

            {productDetailTab === 'overview' && (
              <div style={{ display: 'grid', gap: 12, padding: 10 }}>
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                  gap: 10,
                }}>
                  <article style={{ ...cardStyle, minHeight: 116, borderRadius: 7, padding: 10 }}>
                    <h3 style={{ margin: '0 0 9px', color: '#1e293b', fontSize: 12 }}>Batch &amp; Expiry Information</h3>
                    {selectedProductLatestBatch ? (
                      <div style={{ display: 'grid', gap: 7 }}>
                        {[
                          ['Active Batch', selectedProductLatestBatch.batchNumber],
                          ['Purchase Cost', `${formatCurrency(selectedProductLatestBatch.purchasePrice || selectedProductLatestBatch.inventoryUnitCost)} / ${selectedProduct.baseUnit || 'PCS'}`],
                          ['Received Date', formatDate(selectedProductLatestBatch.createdAt)],
                          ['Expiry Date', formatDate(selectedProductLatestBatch.expiryDate)],
                        ].map(([label, value]) => (
                          <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 11 }}>
                            <span style={{ color: '#697789' }}>{label}</span>
                            <strong style={{ color: '#1f2937', textAlign: 'right' }}>{value}</strong>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p style={{ margin: 0, color: '#718096', fontSize: 11 }}>No verified batches are available.</p>
                    )}
                  </article>

                  <article style={{ ...cardStyle, minHeight: 116, borderRadius: 7, padding: 10 }}>
                    <h3 style={{ margin: '0 0 9px', color: '#1e293b', fontSize: 12 }}>Latest Packing Operation</h3>
                    {selectedProductLatestSourceOrder ? (
                      <>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, color: '#16804a', fontSize: 11 }}>
                          <strong>{selectedProductLatestSourceOrder.packingNumber}</strong>
                          <span>{formatDate(selectedProductLatestSourceOrder.productionDate)}</span>
                        </div>
                        <p style={{ margin: '7px 0', color: '#536174', fontSize: 11 }}>
                          {formatQuantity(
                            Math.max(0, Number(selectedProductLatestSourceOrder.consumedQuantity || 0) -
                              Number(selectedProductLatestSourceOrder.wastageQuantity || 0)),
                            'KG',
                          )} consumed
                        </p>
                        {(selectedProductLatestSourceOrder.outputs || []).map((output) => (
                          <div key={output.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 5, fontSize: 11 }}>
                            <span>{productName(output.product)}</span>
                            <strong>{formatQuantity(output.quantity, output.quantityUnit)}</strong>
                          </div>
                        ))}
                      </>
                    ) : (
                      <p style={{ margin: 0, color: '#718096', fontSize: 11 }}>No completed packing operation is linked to this product.</p>
                    )}
                  </article>

                  <article style={{ ...cardStyle, minHeight: 116, borderRadius: 7, padding: 10 }}>
                    <h3 style={{ margin: '0 0 9px', color: '#1e293b', fontSize: 12 }}>
                      {selectedProductType === 'RAW_MATERIAL' ? 'Recent Verified Batches' : 'Price & Tax Information'}
                    </h3>
                    {selectedProductType === 'RAW_MATERIAL' ? (
                      selectedProductVerifiedBatches.slice(0, 4).map((batch) => (
                        <div key={batch.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 6, fontSize: 11 }}>
                          <span style={{ color: '#16804a' }}>{batch.batchNumber}</span>
                          <strong>{formatQuantity(batch.availableQuantity, selectedProduct.baseUnit || 'KG')}</strong>
                        </div>
                      ))
                    ) : (
                      <div style={{ display: 'grid', gap: 8 }}>
                        {[
                          ['Default MRP', formatCurrency(selectedProduct.MRP)],
                          ['Selling Price', formatCurrency(selectedProduct.salesPrice)],
                          ['GST Rate', `${Number(selectedProduct.taxRate || 0)}%`],
                        ].map(([label, value]) => (
                          <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 11 }}>
                            <span style={{ color: '#697789' }}>{label}</span>
                            <strong>{value}</strong>
                          </div>
                        ))}
                      </div>
                    )}
                  </article>
                </div>

                {selectedProductConfigurations.length > 0 && (
                  <div>
                    <h3 style={{ margin: '0 0 8px', color: '#1e293b', fontSize: 12 }}>
                      {selectedProductType === 'RAW_MATERIAL' ? 'Linked Finished Products' : 'Raw Material Source'}
                    </h3>
                    <div style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))',
                      gap: 8,
                    }}>
                      {selectedProductConfigurations.map((configuration) => {
                        const isRawMaterial = Number(configuration.rawMaterialProductId) === Number(selectedProduct.id);
                        const relatedProduct = isRawMaterial
                          ? configuration.finishedProduct || productById.get(Number(configuration.finishedProductId))
                          : configuration.rawMaterialProduct || productById.get(Number(configuration.rawMaterialProductId));
                        const relatedBatches = productBatchesById[Number(relatedProduct?.id)];
                        const relatedAvailable = getProductInventoryMetrics(
                          relatedProduct,
                          inventoryProductType(relatedProduct),
                          relatedBatches,
                        ).availableQuantity;
                        return (
                          <button
                            key={configuration.id}
                            type="button"
                            onClick={() => {
                              if (relatedProduct) {
                                setSelectedProductId(Number(relatedProduct.id));
                                setProductDetailTab('overview');
                              }
                            }}
                            style={{
                              display: 'grid',
                              gap: 5,
                              padding: 10,
                              border: '1px solid #e0e5eb',
                              borderRadius: 7,
                              background: '#fff',
                              color: '#1e293b',
                              textAlign: 'left',
                              cursor: 'pointer',
                            }}
                          >
                            <span style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                              <strong style={{ fontSize: 11 }}>{productName(relatedProduct)}</strong>
                              <strong style={{ padding: '2px 5px', borderRadius: 4, background: '#dcfce7', color: '#16804a', fontSize: 10 }}>
                                {formatQuantity(relatedAvailable, relatedProduct?.baseUnit || 'PCS')}
                              </strong>
                            </span>
                            <span style={{ color: '#718096', fontSize: 10 }}>
                              {relatedProduct?.sku || 'No SKU'} · {formatPackSize(configuration.rawQuantityPerPack)}
                            </span>
                            <span style={{ color: '#536174', fontSize: 10 }}>
                              MRP {formatCurrency(relatedProduct?.MRP)} · Sell {formatCurrency(relatedProduct?.salesPrice)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {productDetailTab === 'batches' && (
              <div style={{ padding: 10 }}>
                <p style={{ margin: '0 0 9px', color: '#687588', fontSize: 11 }}>
                  Each batch tracks its own MRP and selling price from its purchase or packing operation.
                </p>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ ...tableStyle, minWidth: 930 }}>
                    <thead>
                      <tr>{['Batch Number', 'Source Raw Batch', 'Packing Ref', 'Packing Date', 'Initial Qty', 'Available Qty', 'MRP', 'Selling Price', 'Expiry Date', 'Status'].map((heading) => (
                        <th key={heading} style={{ ...cellStyle, padding: '8px 7px', color: '#5d6877', fontSize: 10, fontWeight: 600, background: '#f7f8fa' }}>{heading}</th>
                      ))}</tr>
                    </thead>
                    <tbody>
                      {productDetailBatches.map((batch) => {
                        const packingOrder = orders.find((order) =>
                          (order.outputs || []).some((output) =>
                            Number(output.productBatchId || output.batch?.id) === Number(batch.id)));
                        const batchStatus = batch.reconciliationStatus !== 'VERIFIED'
                          ? 'Needs Count'
                          : Number(batch.availableQuantity || 0) <= 0
                            ? 'Depleted'
                            : batchIsExpiringSoon(batch)
                              ? 'Expiring Soon'
                              : 'Active';
                        const batchStatusColor = batchStatus === 'Active' ? '#16804a'
                          : batchStatus === 'Expiring Soon' ? '#b45309' : '#64748b';
                        const batchStatusBackground = batchStatus === 'Active' ? '#dcfce7'
                          : batchStatus === 'Expiring Soon' ? '#fef3c7' : '#eef1f4';
                        return (
                          <tr key={batch.id}>
                            <td style={{ ...cellStyle, padding: '8px 7px', color: '#087443', fontSize: 10, fontWeight: 700 }}>{batch.batchNumber || `Batch ${batch.id}`}</td>
                            <td style={{ ...cellStyle, padding: '8px 7px', color: '#16804a', fontSize: 10 }}>{packingOrder?.sourceBatch?.batchNumber || '—'}</td>
                            <td style={{ ...cellStyle, padding: '8px 7px', color: '#16804a', fontSize: 10 }}>{packingOrder?.packingNumber || '—'}</td>
                            <td style={{ ...cellStyle, padding: '8px 7px', fontSize: 10 }}>{packingOrder ? formatDate(packingOrder.productionDate) : '—'}</td>
                            <td style={{ ...cellStyle, padding: '8px 7px', fontSize: 10 }}>{formatQuantity(batch.totalReceivedQuantity ?? batch.quantity, selectedProduct.baseUnit || 'PCS')}</td>
                            <td style={{ ...cellStyle, padding: '8px 7px', color: Number(batch.availableQuantity || 0) > 0 ? '#16804a' : '#b91c1c', fontSize: 10, fontWeight: 700 }}>{formatQuantity(batch.availableQuantity, selectedProduct.baseUnit || 'PCS')}</td>
                            <td style={{ ...cellStyle, padding: '8px 7px', fontSize: 10 }}>{formatCurrency(batch.mrp)}</td>
                            <td style={{ ...cellStyle, padding: '8px 7px', fontSize: 10 }}>{formatCurrency(batch.salePrice)}</td>
                            <td style={{ ...cellStyle, padding: '8px 7px', fontSize: 10 }}>{formatDate(batch.expiryDate)}</td>
                            <td style={{ ...cellStyle, padding: '8px 7px' }}>
                              <span style={{ padding: '3px 5px', borderRadius: 4, color: batchStatusColor, background: batchStatusBackground, fontSize: 10, fontWeight: 700 }}>
                                {batchStatus}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                      {!productDetailLoading && !productDetailBatches.length && (
                        <tr><td style={{ ...cellStyle, color: '#64748b' }} colSpan="10">No batches are recorded for this product.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {productDetailTab === 'packing' && (
              <div style={{ padding: 10, overflowX: 'auto' }}>
                <table style={{ ...tableStyle, minWidth: 720 }}>
                  <thead>
                    <tr>{['Packing Ref', 'Packing Date', 'Source Batch', 'Outputs', 'Raw Consumed', 'Wastage', 'Status'].map((heading) => (
                      <th key={heading} style={{ ...cellStyle, padding: '8px 7px', color: '#5d6877', fontSize: 10, fontWeight: 600, background: '#f7f8fa' }}>{heading}</th>
                    ))}</tr>
                  </thead>
                  <tbody>
                    {selectedProductOrders.map((order) => (
                      <tr key={order.id}>
                        <td style={{ ...cellStyle, padding: '8px 7px', color: '#16804a', fontSize: 10 }}>{order.packingNumber}</td>
                        <td style={{ ...cellStyle, padding: '8px 7px', fontSize: 10 }}>{formatDate(order.productionDate)}</td>
                        <td style={{ ...cellStyle, padding: '8px 7px', color: '#16804a', fontSize: 10 }}>{order.sourceBatch?.batchNumber || '—'}</td>
                        <td style={{ ...cellStyle, padding: '8px 7px', fontSize: 10 }}>
                          {(order.outputs || []).map((output) => (
                            <div key={output.id}>{productName(output.product)} · {formatQuantity(output.quantity, output.quantityUnit)}</div>
                          ))}
                        </td>
                        <td style={{ ...cellStyle, padding: '8px 7px', fontSize: 10 }}>{formatQuantity(Math.max(0, Number(order.consumedQuantity || 0) - Number(order.wastageQuantity || 0)), 'KG')}</td>
                        <td style={{ ...cellStyle, padding: '8px 7px', fontSize: 10 }}>{formatQuantity(order.wastageQuantity, 'KG')}</td>
                        <td style={{ ...cellStyle, padding: '8px 7px', fontSize: 10 }}>{order.status}</td>
                      </tr>
                    ))}
                    {!selectedProductOrders.length && (
                      <tr><td style={{ ...cellStyle, color: '#64748b' }} colSpan="7">No packing history is available for this product.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {productDetailTab === 'linked' && (
              <div style={{ display: 'grid', gap: 8, padding: 10 }}>
                {selectedProductConfigurations.map((configuration) => {
                  const isRawMaterial = Number(configuration.rawMaterialProductId) === Number(selectedProduct.id);
                  const relatedProduct = isRawMaterial
                    ? configuration.finishedProduct || productById.get(Number(configuration.finishedProductId))
                    : configuration.rawMaterialProduct || productById.get(Number(configuration.rawMaterialProductId));
                  return (
                    <div key={configuration.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: 10, border: '1px solid #e0e5eb', borderRadius: 7, fontSize: 11 }}>
                      <div>
                        <strong>{productName(relatedProduct)}</strong>
                        <span style={{ display: 'block', marginTop: 4, color: '#718096' }}>{relatedProduct?.sku || 'No SKU'}</span>
                      </div>
                      <span style={{ color: '#536174' }}>
                        {isRawMaterial ? 'Finished product' : 'Raw material'} · {formatPackSize(configuration.rawQuantityPerPack)} · {configuration.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                  );
                })}
                {!selectedProductConfigurations.length && (
                  <p style={{ margin: 0, color: '#64748b', fontSize: 11 }}>No linked pack configurations are available.</p>
                )}
              </div>
            )}
          </section>
        </section>
      )}

      {activeTab === 'stock' && (
        <section style={{ ...cardStyle, display: 'grid', gap: 14 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
            <h2 style={{ margin: 0, fontSize: 20 }}>Product batch stock</h2>
          </div>
          <InventoryTableToolbar
            search={search}
            onSearchChange={(value) => {
              setSearch(value);
              setBatchPage(1);
            }}
            searchPlaceholder="Search product, SKU, or batch"
            resultCount={inventoryBatches.length}
            totalCount={batchPagination.total}
            onReset={resetBatchFilters}
          >
            <label style={{ display: 'grid', gap: 4, minWidth: 140, color: '#475569', fontSize: 14, fontWeight: 600 }}>
              Category
              <SearchableOptionSelect
                ariaLabel="Filter batches by category"
                placeholder="All categories"
                searchPlaceholder="Search categories..."
                emptyMessage="No matching categories found."
                value={batchFilters.categoryId}
                onChange={(value) => updateBatchFilter('categoryId', value)}
                options={[
                  { value: '', label: 'All categories' },
                  ...categoryOptions.map((category) => ({
                    value: String(category.id),
                    label: category.label,
                  })),
                ]}
                style={inputStyle}
              >
              </SearchableOptionSelect>
            </label>
            <label style={{ display: 'grid', gap: 4, minWidth: 140, color: '#475569', fontSize: 14, fontWeight: 600 }}>
              Brand
              <SearchableOptionSelect
                ariaLabel="Filter batches by brand"
                placeholder="All brands"
                searchPlaceholder="Search brands..."
                emptyMessage="No matching brands found."
                value={batchFilters.brandId}
                onChange={(value) => updateBatchFilter('brandId', value)}
                options={[
                  { value: '', label: 'All brands' },
                  ...brandOptions.map((brand) => ({
                    value: String(brand.id),
                    label: brand.label,
                  })),
                ]}
                style={inputStyle}
              >
              </SearchableOptionSelect>
            </label>
            <label style={{ display: 'grid', gap: 4, minWidth: 140, color: '#475569', fontSize: 14, fontWeight: 600 }}>
              Batch status
              <SearchableOptionSelect
                ariaLabel="Filter batches by status"
                placeholder="All statuses"
                searchPlaceholder="Search batch statuses..."
                emptyMessage="No matching statuses found."
                value={batchFilters.status}
                onChange={(value) => updateBatchFilter('status', value)}
                options={batchStatusOptions}
                style={inputStyle}
              >
              </SearchableOptionSelect>
            </label>
            <label style={{ display: 'grid', gap: 4, minWidth: 140, color: '#475569', fontSize: 14, fontWeight: 600 }}>
              Availability
              <SearchableOptionSelect
                ariaLabel="Filter batches by availability"
                placeholder="Any quantity"
                searchPlaceholder="Search availability..."
                emptyMessage="No matching availability options found."
                value={batchFilters.availability}
                onChange={(value) => updateBatchFilter('availability', value)}
                options={batchAvailabilityOptions}
                style={inputStyle}
              >
              </SearchableOptionSelect>
            </label>
            <label style={{ display: 'grid', gap: 4, minWidth: 145, color: '#475569', fontSize: 14, fontWeight: 600 }}>
              Expiry from
              <input
                aria-label="Expiry from"
                type="date"
                value={batchFilters.expiryFrom}
                max={batchFilters.expiryTo || undefined}
                onChange={(event) => updateBatchFilter('expiryFrom', event.target.value)}
                style={inputStyle}
              />
            </label>
            <label style={{ display: 'grid', gap: 4, minWidth: 145, color: '#475569', fontSize: 14, fontWeight: 600 }}>
              Expiry to
              <input
                aria-label="Expiry to"
                type="date"
                value={batchFilters.expiryTo}
                min={batchFilters.expiryFrom || undefined}
                onChange={(event) => updateBatchFilter('expiryTo', event.target.value)}
                style={inputStyle}
              />
            </label>
          </InventoryTableToolbar>
          <div style={{ overflowX: 'auto' }}>
            <table style={tableStyle}>
              <thead><tr>{['Product', 'SKU', 'Category', 'Brand', 'Batch', 'Available', 'Expiry', 'Status', 'MRP', 'Sale price'].map((heading) => <th key={heading} style={cellStyle}>{heading}</th>)}</tr></thead>
              <tbody>
                {inventoryBatches.map((batch) => (
                  <tr key={batch.id}>
                    <td style={cellStyle}>{productName(batch.Product)}</td>
                    <td style={cellStyle}>{batch.Product?.sku || '—'}</td>
                    <td style={cellStyle}>{categoryNamesById.get(String(batch.Product?.categoryId)) || '—'}</td>
                    <td style={cellStyle}>{brandNamesById.get(String(batch.Product?.brandId)) || '—'}</td>
                    <td style={cellStyle}>{batch.batchNumber}</td>
                    <td style={cellStyle}>{batch.availableQuantity} {batch.Product?.baseUnit || ''}</td>
                    <td style={cellStyle}>{batch.expiryDate ? String(batch.expiryDate).slice(0, 10) : '—'}</td>
                    <td style={cellStyle}>{batch.reconciliationStatus || 'PENDING'}</td>
                    <td style={cellStyle}>{batch.mrp ?? '—'}</td>
                    <td style={cellStyle}>{batch.salePrice ?? '—'}</td>
                  </tr>
                ))}
                {!inventoryLoading && !inventoryBatches.length && <tr><td style={cellStyle} colSpan="10">No batches match these filters.</td></tr>}
                {inventoryLoading && <tr><td style={{ ...cellStyle, color: '#64748b' }} colSpan="10">Loading batches…</td></tr>}
              </tbody>
            </table>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
            <span style={{ color: '#64748b', fontSize: 14 }}>{batchPagination.total} batches</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" style={{ ...buttonStyle, background: '#e2e8f0', color: '#334155' }} onClick={() => setBatchPage((page) => Math.max(1, page - 1))} disabled={batchPage <= 1}>Previous</button>
              <span style={{ padding: '10px 4px' }}>Page {batchPage}</span>
              <button type="button" style={{ ...buttonStyle, background: '#e2e8f0', color: '#334155' }} onClick={() => setBatchPage((page) => page + 1)} disabled={batchPage * batchPagination.pageSize >= batchPagination.total}>Next</button>
            </div>
          </div>
        </section>
      )}

      {activeTab === 'packing' && (
        <section style={{ display: 'grid', gap: 10 }}>
          {!rawProducts.length ? (
            <div style={{ ...cardStyle, borderRadius: 8, color: '#64748b', fontSize: 13 }}>
              No active raw-material packing configurations are available.{' '}
              <button
                type="button"
                onClick={() => navigateInventorySection('products')}
                style={{ padding: 0, border: 0, background: 'transparent', color: '#087443', fontWeight: 700, cursor: 'pointer' }}
              >
                Open Product Setup
              </button>
            </div>
          ) : (
            <form onSubmit={handleCompletePacking} style={{ display: 'grid', gap: 9 }}>
              <section style={{ ...cardStyle, display: 'grid', gap: 8, padding: 10, borderRadius: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '0 1px 5px', borderBottom: '1px solid #e2e7ed' }}>
                  <h2 style={{ margin: 0, color: '#253247', fontSize: 14 }}>Section A · Source Material</h2>
                  <span style={{ color: '#687588', fontSize: 12 }}>Select bulk raw material &amp; batch</span>
                </div>
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))',
                  gap: 9,
                  alignItems: 'end',
                }}>
                  <label style={{ display: 'grid', gap: 4, color: '#253247', fontSize: 13 }}>
                    Raw Material Product
                    <SearchableOptionSelect
                      ariaLabel="Raw material to pack"
                      placeholder="Select raw material"
                      searchPlaceholder="Search raw materials..."
                      emptyMessage="No matching raw materials found."
                      options={[
                        { value: '', label: 'Select raw material' },
                        ...rawProductOptions,
                      ]}
                      value={packingForm.rawMaterialProductId}
                      onChange={(value) => {
                        setPackingForm((current) => ({
                          ...current,
                          rawMaterialProductId: value,
                          sourceProductBatchId: '',
                        }));
                        setExcludedOutputProductIds([]);
                        setShowAddOutputProduct(false);
                        setOutputProductToAdd('');
                      }}
                      style={packingInputStyle}
                    />
                  </label>
                  <label style={{ display: 'grid', gap: 4, color: '#253247', fontSize: 13 }}>
                    Source Batch
                    <SearchableOptionSelect
                      ariaLabel="Verified source batch"
                      placeholder={batchLoading ? 'Loading batches…' : 'Select verified batch'}
                      searchPlaceholder="Search batches..."
                      emptyMessage="No matching verified batches found."
                      options={[
                        { value: '', label: batchLoading ? 'Loading batches…' : 'Select verified batch' },
                        ...rawBatchOptions,
                      ]}
                      value={packingForm.sourceProductBatchId}
                      onChange={(value) => setPackingForm((current) => ({
                        ...current,
                        sourceProductBatchId: value,
                      }))}
                      disabled={batchLoading || !rawBatches.length}
                      style={packingInputStyle}
                    />
                  </label>
                  <label style={{ display: 'grid', gap: 4, color: '#253247', fontSize: 13 }}>
                    Packing Date
                    <input
                      type="date"
                      value={packingForm.productionDate}
                      onChange={(event) => setPackingForm((current) => ({
                        ...current,
                        productionDate: event.target.value,
                      }))}
                      style={packingInputStyle}
                      required
                    />
                  </label>
                  <div style={{
                    minHeight: 40,
                    padding: '6px 9px',
                    border: '1px solid #a7e7bd',
                    borderRadius: 6,
                    background: '#e6fbec',
                  }}>
                    <span style={{ display: 'block', color: '#42634c', fontSize: 12 }}>
                      Available Stock{selectedSourceBatch?.purchasePrice != null
                        ? ` · ${formatCurrency(selectedSourceBatch.purchasePrice)}/KG`
                        : ''}
                    </span>
                    <strong style={{ display: 'block', marginTop: 2, color: '#087443', fontSize: 17 }}>
                      {selectedSourceBatch ? formatQuantity(selectedSourceBatch.availableQuantity, 'KG') : 'Select a batch'}
                    </strong>
                  </div>
                </div>
              </section>

              <section style={{ ...cardStyle, padding: 0, borderRadius: 8, overflow: 'hidden' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '8px 10px', borderBottom: '1px solid #e4e8ed' }}>
                  <div>
                    <h2 style={{ margin: 0, color: '#253247', fontSize: 14 }}>Section B · Finished Product Outputs</h2>
                    <p style={{ margin: '3px 0 0', color: '#687588', fontSize: 12 }}>Suggested Selling Price uses the bulk price per KG × pack size; you can edit it for each SKU.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAddOutputProduct((visible) => !visible)}
                    style={{ ...packingInputStyle, minHeight: 32, padding: '5px 10px', color: '#087443', fontWeight: 700, cursor: 'pointer' }}
                  >
                    <FiPlus size={12} style={{ marginRight: 5, verticalAlign: 'middle' }} />
                    Add Product
                  </button>
                </div>
                {showAddOutputProduct && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 7, padding: '7px 10px', borderBottom: '1px solid #e4e8ed', background: '#fbfcfd' }}>
                    {addableOutputConfigurations.length ? (
                      <>
                        <div style={{ width: 240 }}>
                          <SearchableOptionSelect
                            ariaLabel="Choose a configured product to add"
                            placeholder="Select configured product"
                            searchPlaceholder="Search products..."
                            emptyMessage="No matching configured products."
                            options={outputProductOptions}
                            value={outputProductToAdd}
                            onChange={setOutputProductToAdd}
                            style={packingInputStyle}
                          />
                        </div>
                        <button
                          type="button"
                          disabled={!outputProductToAdd}
                          onClick={() => {
                            setExcludedOutputProductIds((current) =>
                              current.filter((productId) => productId !== Number(outputProductToAdd)));
                            setOutputProductToAdd('');
                            setShowAddOutputProduct(false);
                          }}
                          style={{ ...packingInputStyle, minHeight: 32, padding: '5px 10px', color: '#087443', cursor: 'pointer' }}
                        >
                          Add
                        </button>
                      </>
                    ) : (
                      <>
                        <span style={{ color: '#687588', fontSize: 13 }}>All configured finished products are already listed.</span>
                        <button
                          type="button"
                          onClick={() => navigateInventorySection('products')}
                          style={{ padding: 0, border: 0, background: 'transparent', color: '#087443', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}
                        >
                          Manage product setup
                        </button>
                      </>
                    )}
                  </div>
                )}
                {outputConfigurations.length ? (
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ ...tableStyle, minWidth: 680 }}>
                      <thead>
                        <tr>{['Finished Product', 'Pack Size', 'Qty to Pack', 'MRP (₹)', 'Selling Price (₹)', 'Material Req.', 'Expiry Date', 'Remove'].map((heading) => (
                          <th key={heading} style={{ ...cellStyle, padding: '9px 8px', color: '#5d6877', fontSize: 12, fontWeight: 600, background: '#f7f8fa' }}>{heading}</th>
                        ))}</tr>
                      </thead>
                      <tbody>
                        {outputConfigurations.map((configuration) => {
                          const values = outputValues[configuration.finishedProductId] || {};
                          const product = configuration.finishedProduct || productById.get(Number(configuration.finishedProductId));
                          const outputQuantity = Number(values.quantity || 0);
                          const materialRequired = outputQuantity * Number(configuration.rawQuantityPerPack || 0);
                          return (
                            <tr key={configuration.id}>
                              <td style={{ ...cellStyle, padding: '9px 8px', fontSize: 12, fontWeight: 700 }}>{productName(product)}</td>
                              <td style={{ ...cellStyle, padding: '9px 8px', color: '#687588', fontSize: 12 }}>{formatPackSize(configuration.rawQuantityPerPack)}</td>
                              <td style={{ ...cellStyle, padding: '5px 6px' }}>
                                <input
                                  aria-label={`Quantity to pack for ${productName(product)}`}
                                  type="number"
                                  min="0"
                                  step={product?.baseUnit === 'KG' ? '0.001' : '1'}
                                  value={values.quantity || ''}
                                  onChange={(event) => setOutputValue(configuration.finishedProductId, 'quantity', event.target.value)}
                                  style={{ ...packingInputStyle, width: 76, minHeight: 30, padding: '4px 6px', textAlign: 'center' }}
                                />
                              </td>
                              <td style={{ ...cellStyle, padding: '5px 6px' }}>
                                <input
                                  aria-label={`MRP for ${productName(product)}`}
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={values.mrp ?? product?.MRP ?? ''}
                                  onChange={(event) => setOutputValue(configuration.finishedProductId, 'mrp', event.target.value)}
                                  style={{ ...packingInputStyle, width: 72, minHeight: 30, padding: '4px 6px', textAlign: 'center' }}
                                />
                              </td>
                              <td style={{ ...cellStyle, padding: '5px 6px' }}>
                                <input
                                  aria-label={`Selling price for ${productName(product)}`}
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={
                                    values.salePrice ??
                                    suggestedPackSalePrice(configuration) ??
                                    product?.salesPrice ??
                                    product?.sellingPrice ??
                                    ''
                                  }
                                  onChange={(event) => setOutputValue(configuration.finishedProductId, 'salePrice', event.target.value)}
                                  style={{ ...packingInputStyle, width: 72, minHeight: 30, padding: '4px 6px', textAlign: 'center' }}
                                />
                              </td>
                              <td style={{ ...cellStyle, padding: '9px 8px', textAlign: 'right', fontSize: 12, fontWeight: 700 }}>
                                {formatQuantity(materialRequired, 'KG')}
                              </td>
                              <td style={{ ...cellStyle, padding: '5px 6px' }}>
                                <input
                                  aria-label={`Expiry date for ${productName(product)}`}
                                  type="date"
                                  value={values.expiryDate || ''}
                                  onChange={(event) => setOutputValue(configuration.finishedProductId, 'expiryDate', event.target.value)}
                                  style={{ ...packingInputStyle, width: 120, minHeight: 30, padding: '4px 6px' }}
                                />
                              </td>
                              <td style={{ ...cellStyle, padding: '5px 6px', textAlign: 'center' }}>
                                <button
                                  type="button"
                                  aria-label={`Remove ${productName(product)} from packing`}
                                  title="Remove product"
                                  onClick={() => {
                                    setExcludedOutputProductIds((current) => [
                                      ...current,
                                      Number(configuration.finishedProductId),
                                    ]);
                                    setOutputValue(configuration.finishedProductId, 'quantity', '');
                                  }}
                                  style={{ padding: 3, border: 0, background: 'transparent', color: '#334155', cursor: 'pointer' }}
                                >
                                  <FiTrash2 size={13} />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p style={{ margin: 0, padding: 10, color: '#687588', fontSize: 13 }}>
                    Add at least one configured finished product to this packing run.
                  </p>
                )}
              </section>

              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                gap: 9,
              }}>
                <section style={{ ...cardStyle, display: 'grid', gap: 8, padding: 10, borderRadius: 8 }}>
                  <div style={{ paddingBottom: 6, borderBottom: '1px solid #e4e8ed' }}>
                    <h2 style={{ margin: 0, color: '#253247', fontSize: 14 }}>Section C · Material Consumption Summary</h2>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 5 }}>
                    <div>
                      <span style={{ display: 'block', color: '#687588', fontSize: 12 }}>Total Source</span>
                      <strong style={{ display: 'block', marginTop: 4, fontSize: 13 }}>{selectedSourceBatch ? formatQuantity(selectedSourceBatch.availableQuantity, 'KG') : '—'}</strong>
                    </div>
                    <div>
                      <span style={{ display: 'block', color: '#687588', fontSize: 12 }}>Consumed</span>
                      <strong style={{ display: 'block', marginTop: 4, color: '#16804a', fontSize: 13 }}>{formatQuantity(plannedMaterialQuantity, 'KG')}</strong>
                    </div>
                    <label style={{ display: 'grid', gap: 3, color: '#687588', fontSize: 12 }}>
                      Wastage
                      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 64px', gap: 4 }}>
                        <input
                          aria-label={`Wastage quantity in ${packingForm.wastageUnit === 'GRAM' ? 'grams' : 'kilograms'}`}
                          type="number"
                          min="0"
                          step={packingForm.wastageUnit === 'GRAM' ? '1' : '0.001'}
                          value={packingForm.wastageQuantity}
                          onChange={(event) => setPackingForm((current) => ({
                            ...current,
                            wastageQuantity: event.target.value,
                          }))}
                          style={{ ...packingInputStyle, minHeight: 28, padding: '3px 6px', fontSize: 13 }}
                        />
                        <select
                          aria-label="Wastage unit"
                          value={packingForm.wastageUnit}
                          onChange={(event) => {
                            const wastageUnit = event.target.value;
                            setPackingForm((current) => ({
                              ...current,
                              wastageQuantity: String(convertPackQuantity(
                                current.wastageQuantity,
                                current.wastageUnit,
                                wastageUnit,
                              )),
                              wastageUnit,
                            }));
                          }}
                          style={{ ...packingInputStyle, minHeight: 28, padding: '3px 4px', fontSize: 12 }}
                        >
                          <option value="GRAM">g</option>
                          <option value="KG">kg</option>
                        </select>
                      </div>
                    </label>
                    <div>
                      <span style={{ display: 'block', color: '#687588', fontSize: 12 }}>Remaining</span>
                      <strong style={{ display: 'block', marginTop: 4, color: sourceBatchRemaining < -0.000001 ? '#b91c1c' : '#16804a', fontSize: 13 }}>
                        {selectedSourceBatch ? formatQuantity(sourceBatchRemaining, 'KG') : '—'}
                      </strong>
                    </div>
                  </div>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4, color: '#687588', fontSize: 12 }}>
                      <span>Batch Utilization</span>
                      <span>{Math.round(packingUtilization)}%</span>
                    </div>
                    <div style={{ height: 7, borderRadius: 6, background: '#edf0f3', overflow: 'hidden' }}>
                      <div style={{ width: `${packingUtilization}%`, height: '100%', background: '#087443', transition: 'width .15s ease' }} />
                    </div>
                  </div>
                </section>

                <section style={{ ...cardStyle, display: 'grid', gap: 8, padding: 10, borderRadius: 8 }}>
                  <div style={{ paddingBottom: 6, borderBottom: '1px solid #e4e8ed' }}>
                    <h2 style={{ margin: 0, color: '#253247', fontSize: 14 }}>Section D · Final Confirmation</h2>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 7 }}>
                    {[
                      ['Source Product', productName(productById.get(Number(packingForm.rawMaterialProductId)))],
                      ['Source Batch', selectedSourceBatch?.batchNumber || '—'],
                      ['Packing Date', formatDate(packingForm.productionDate)],
                      ['SKUs to Create', outputConfigurations.filter((configuration) =>
                        Number(outputValues[configuration.finishedProductId]?.quantity || 0) > 0).length],
                      ['Total Output', plannedOutputSummary],
                      ['Remaining Raw Material', selectedSourceBatch ? formatQuantity(sourceBatchRemaining, 'KG') : '—'],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <span style={{ display: 'block', color: '#687588', fontSize: 12 }}>{label}</span>
                        <strong style={{ display: 'block', marginTop: 3, color: label === 'Remaining Raw Material' ? '#16804a' : '#263449', fontSize: 13 }}>
                          {value}
                        </strong>
                      </div>
                    ))}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, paddingTop: 5, borderTop: '1px solid #e4e8ed' }}>
                    <button
                      type="button"
                      onClick={() => navigateInventorySection('management')}
                      style={{ ...packingInputStyle, minHeight: 32, padding: '5px 12px', cursor: 'pointer', color: '#334155' }}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      style={{ ...buttonStyle, minHeight: 32, padding: '5px 12px', borderRadius: 5, background: '#087443', fontSize: 13 }}
                      disabled={saving || batchLoading || !selectedSourceBatch ||
                        !plannedOutputQuantity || sourceBatchRemaining < -0.000001}
                    >
                      {saving ? 'Completing…' : '✓ Complete Packing'}
                    </button>
                  </div>
                </section>
              </div>
            </form>
          )}
        </section>
      )}

      {activeTab === 'products' && (
        <div style={{ display: 'grid', gap: 12 }}>
          <section style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '10px 12px', borderBottom: '1px solid #e4e8ed', background: '#f8fafc' }}>
              <div>
                <h2 style={{ margin: 0, color: '#253247', fontSize: 15 }}>
                  {editingConfigurationId ? 'Edit Product Packing Relationship' : 'Create Product Packing Relationship'}
                </h2>
                <p style={{ margin: '3px 0 0', color: '#687588', fontSize: 12 }}>
                  Connect a raw material to a finished product and define its consumption quantity.
                </p>
              </div>
              <span style={{ flexShrink: 0, padding: '5px 9px', borderRadius: 5, background: '#dcfce7', color: '#166534', fontSize: 11, fontWeight: 700 }}>
                Pack Consumption: {packConsumptionPreview}
              </span>
            </div>
            <form onSubmit={handleSaveConfiguration} style={{ display: 'grid', gap: 12, padding: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10, alignItems: 'start' }}>
                <label style={inventoryFormLabelStyle}>
                  <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <span>1. Select Raw Material</span>
                    <span style={{ color: '#087443', fontSize: 11 }}>Source</span>
                  </span>
                  <SearchableOptionSelect
                    ariaLabel="Raw material for pack configuration"
                    placeholder="Select raw material"
                    searchPlaceholder="Search raw materials..."
                    emptyMessage="No matching raw materials found."
                    value={configurationForm.rawMaterialProductId}
                    onChange={(value) => setConfigurationForm((current) => ({
                      ...current,
                      rawMaterialProductId: value,
                      finishedProductId: Number(value) === Number(current.finishedProductId)
                        ? ''
                        : editingConfigurationId
                          ? current.finishedProductId
                          : '',
                    }))}
                    options={[
                      { value: '', label: 'Select raw material' },
                      ...rawMaterialOptions,
                    ]}
                    style={packingInputStyle}
                  />
                  <span style={{ color: '#687588', fontSize: 11 }}>
                    Selected: {selectedRawId ? productName(productById.get(selectedRawId)) : '—'}
                  </span>
                </label>
                <label style={inventoryFormLabelStyle}>
                  <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <span>2. Select Finished Product</span>
                    <span style={{ color: '#087443', fontSize: 11 }}>Output SKU</span>
                  </span>
                  <SearchableOptionSelect
                    ariaLabel="Finished product for pack configuration"
                    placeholder="Select finished product"
                    searchPlaceholder="Search finished products..."
                    emptyMessage="No matching finished products found."
                    value={configurationForm.finishedProductId}
                    onChange={(value) => {
                      const productId = Number(value);
                      const setting = productSettingById.get(productId);
                      const product = productById.get(productId);
                      setConfigurationForm((current) => ({
                        ...current,
                        finishedProductId: value,
                        allowDirectSale: Boolean(
                          setting?.allowDirectSale ?? product?.allowDirectSale ?? true,
                        ),
                      }));
                    }}
                    options={[
                      { value: '', label: 'Select finished product' },
                      ...finishedProductOptions,
                    ]}
                    style={packingInputStyle}
                  />
                  <span style={{ color: '#687588', fontSize: 11 }}>
                    Finished good created during packing runs
                  </span>
                </label>
                <label style={inventoryFormLabelStyle}>
                  <span>3. Raw Material Per Pack</span>
                  <span style={{ display: 'flex', gap: 6 }}>
                    <input
                      required
                      type="number"
                      min={isGramPackUnit(configurationForm.rawQuantityUnit) ? '1' : '0.001'}
                      step={isGramPackUnit(configurationForm.rawQuantityUnit) ? '1' : '0.001'}
                      value={configurationForm.rawQuantityPerPack}
                      onChange={(event) => setConfigurationForm((current) => ({
                        ...current,
                        rawQuantityPerPack: event.target.value,
                      }))}
                      style={packingInputStyle}
                    />
                    <select
                      aria-label="Raw material quantity unit"
                      value={configurationForm.rawQuantityUnit}
                      onChange={(event) => changeConfigurationUnit(event.target.value)}
                      style={{ ...packingInputStyle, width: 108, flexShrink: 0 }}
                    >
                      <option value="GRAM">Gram (g)</option>
                      <option value="KG">Kilogram (kg)</option>
                    </select>
                  </span>
                  <span style={{ color: '#687588', fontSize: 11 }}>Consumed per 1 finished pack</span>
                </label>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10, paddingTop: 10, borderTop: '1px solid #e4e8ed' }}>
                {editingConfigurationId && (
                  <label style={inventoryFormLabelStyle}>
                    4. Product Type
                    <SearchableOptionSelect
                      ariaLabel="Product type for finished product"
                      placeholder="Select product type"
                      searchPlaceholder="Search product types..."
                      emptyMessage="No matching product types found."
                      value={configurationForm.inventoryType}
                      onChange={(value) => setConfigurationForm((current) => ({
                        ...current,
                        inventoryType: value,
                        allowDirectSale: value === 'RAW_MATERIAL' ? false : current.allowDirectSale,
                      }))}
                      options={inventoryTypeOptions}
                      style={packingInputStyle}
                    />
                  </label>
                )}
                <label style={inventoryFormLabelStyle}>
                  Direct Sale
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 36, padding: '0 10px', border: '1px solid #d5dce5', borderRadius: 6, background: '#f8fafc' }}>
                    <input
                      aria-label="Allow direct sale"
                      type="checkbox"
                      checked={Boolean(configurationForm.allowDirectSale)}
                      disabled={configurationForm.inventoryType === 'RAW_MATERIAL'}
                      onChange={(event) => setConfigurationForm((current) => ({
                        ...current,
                        allowDirectSale: event.target.checked,
                      }))}
                    />
                    Allow Direct Sale
                  </span>
                </label>
                <label style={inventoryFormLabelStyle}>
                  Active Status
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 36, padding: '0 10px', border: '1px solid #d5dce5', borderRadius: 6, background: '#f8fafc' }}>
                    <input
                      aria-label="Active pack configuration"
                      type="checkbox"
                      checked={Boolean(configurationForm.isActive)}
                      onChange={(event) => setConfigurationForm((current) => ({
                        ...current,
                        isActive: event.target.checked,
                      }))}
                    />
                    Active Configuration
                  </span>
                </label>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 7, paddingTop: 9, borderTop: '1px solid #e4e8ed' }}>
                <button
                  type="button"
                  onClick={() => {
                    setConfigurationForm(emptyPackConfigurationForm);
                    setEditingConfigurationId(null);
                    setError('');
                    setNotice('');
                  }}
                  style={{ ...packingInputStyle, minHeight: 34, width: 'auto', padding: '6px 12px', cursor: 'pointer', color: '#334155' }}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{ ...buttonStyle, minHeight: 34, padding: '6px 12px', borderRadius: 6, background: '#087443', fontSize: 13 }}
                  disabled={saving}
                >
                  {saving ? 'Saving…' : editingConfigurationId ? '✓ Update Configuration' : '✓ Save Configuration'}
                </button>
              </div>
            </form>
            <div
              aria-live="polite"
              style={{
                margin: '0 12px 12px',
                padding: 10,
                border: '1px solid #dbe2ea',
                borderRadius: 7,
                background: '#fff',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <h3 style={{ margin: 0, color: '#0f172a', fontSize: 13 }}>
                  {selectedRawId
                    ? `Finished Products Linked to ${productName(productById.get(selectedRawId))}`
                    : 'Associated Finished Products'}
                </h3>
                {selectedRawId && (
                  <span style={{ color: '#64748b', fontSize: 11 }}>
                    {setupAssociatedConfigurations.length} linked SKUs
                  </span>
                )}
              </div>
              {!selectedRawId ? (
                <p style={{ margin: 0, color: '#64748b', fontSize: 12 }}>
                  Choose a raw material above to see its linked finished products.
                </p>
              ) : setupAssociatedConfigurations.length ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {setupAssociatedConfigurations.map((configuration) => {
                    const finishedProduct = productById.get(Number(configuration.finishedProductId)) ||
                      configuration.finishedProduct;
                    return (
                      <div
                        key={configuration.id}
                        style={{
                          minWidth: 210,
                          padding: '9px 10px',
                          border: '1px solid #e2e8f0',
                          borderRadius: 7,
                          background: '#fff',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 7 }}>
                          <strong style={{ color: '#1e293b', fontSize: 12 }}>{productName(finishedProduct)}</strong>
                          <span style={{ alignSelf: 'flex-start', padding: '2px 6px', borderRadius: 4, color: configuration.isActive ? '#166534' : '#64748b', background: configuration.isActive ? '#dcfce7' : '#e2e8f0', fontSize: 10, fontWeight: 700 }}>
                            {configuration.isActive ? 'Active' : 'Inactive'}
                          </span>
                        </div>
                        <span style={{ display: 'block', marginTop: 3, color: '#64748b', fontSize: 11 }}>
                          {finishedProduct?.sku || 'No SKU'}
                        </span>
                        <span style={{ display: 'block', marginTop: 5, color: '#526071', fontSize: 11 }}>
                          {formatPackSize(configuration.rawQuantityPerPack)} per pack
                        </span>
                        <span style={{ display: 'block', marginTop: 3, color: '#16804a', fontSize: 11, fontWeight: 700 }}>
                          Stock: {getOverallProductStock(finishedProduct)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p style={{ margin: 0, color: '#64748b', fontSize: 12 }}>
                  No finished products are linked to this raw material yet.
                </p>
              )}
            </div>
          </section>

          <section style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '12px 14px', borderBottom: '1px solid #e4e8ed', background: '#f8fafc' }}>
              <div>
                <h2 style={{ margin: 0, color: '#253247', fontSize: 15 }}>Existing Pack Configurations</h2>
                <p style={{ margin: '4px 0 0', color: '#687588', fontSize: 12 }}>
                  Review product types, direct-sale access, and packing relationships.
                </p>
              </div>
              {packConfigurations.some((configuration) => !configuration.isActive) && (
                <button
                  type="button"
                  onClick={() => setShowInactivePackConfigurations((show) => !show)}
                  style={{ ...packingInputStyle, minHeight: 32, padding: '5px 9px', color: '#334155', cursor: 'pointer' }}
                >
                  {showInactivePackConfigurations ? <FiEyeOff size={12} style={{ marginRight: 5, verticalAlign: 'middle' }} /> : <FiEye size={12} style={{ marginRight: 5, verticalAlign: 'middle' }} />}
                  {showInactivePackConfigurations ? 'Hide Removed Links' : 'Show Removed Links'}
                </button>
              )}
            </div>
            <div style={{ overflowX: 'auto', padding: '0 12px 12px' }}>
              <table style={{ ...tableStyle, minWidth: 960 }}>
                <thead>
                  <tr>
                    {['Raw Material', 'Finished SKU', 'Product Type', 'Raw Material Per Pack', 'Direct Sale', 'Status', 'Actions'].map((heading) => (
                      <th key={heading} style={{ ...cellStyle, padding: '9px 8px', color: '#5d6877', fontSize: 12, fontWeight: 700, background: '#f7f8fa' }}>{heading}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visiblePackConfigurations.map((configuration) => {
                    const finishedProduct = productById.get(Number(configuration.finishedProductId)) ||
                      configuration.finishedProduct;
                    const setting = productSettingById.get(Number(configuration.finishedProductId));
                    const productType = setting?.inventoryType || 'FINISHED_GOOD';
                    const allowDirectSale = Boolean(
                      setting?.allowDirectSale ?? finishedProduct?.allowDirectSale ?? true,
                    );
                    const productTypeLabel = inventoryTypeOptions.find(
                      (option) => option.value === productType,
                    )?.label || productType;
                    return (
                      <tr key={configuration.id}>
                        <td style={{ ...cellStyle, padding: '8px', fontSize: 13, fontWeight: 600 }}>
                          {productName(configuration.rawMaterialProduct || productById.get(Number(configuration.rawMaterialProductId)))}
                        </td>
                        <td style={{ ...cellStyle, padding: '8px', fontSize: 13 }}>
                          <strong style={{ display: 'block' }}>{productName(finishedProduct)}</strong>
                          <span style={{ display: 'block', marginTop: 3, color: '#687588', fontSize: 11 }}>
                            {finishedProduct?.sku || 'No SKU'} · Overall stock: {getOverallProductStock(finishedProduct)}
                          </span>
                        </td>
                        <td style={{ ...cellStyle, padding: '8px' }}>
                          <span style={{
                            display: 'inline-block',
                            padding: '3px 7px',
                            borderRadius: 5,
                            color: productType === 'RAW_MATERIAL' ? '#2563eb' : '#596579',
                            background: productType === 'RAW_MATERIAL' ? '#e5f0ff' : '#edf0f3',
                            fontSize: 11,
                            fontWeight: 700,
                          }}>
                            {productTypeLabel}
                          </span>
                        </td>
                        <td style={{ ...cellStyle, padding: '8px', fontSize: 13 }}>
                          {formatPackSize(configuration.rawQuantityPerPack)}
                        </td>
                        <td style={{ ...cellStyle, padding: '8px' }}>
                          <span style={{
                            display: 'inline-block',
                            padding: '3px 7px',
                            borderRadius: 5,
                            color: allowDirectSale ? '#166534' : '#64748b',
                            background: allowDirectSale ? '#dcfce7' : '#e2e8f0',
                            fontSize: 11,
                            fontWeight: 700,
                          }}>
                            {allowDirectSale ? 'Allowed' : 'Disabled'}
                          </span>
                        </td>
                        <td style={{ ...cellStyle, padding: '8px' }}>
                          <span style={{
                            display: 'inline-block',
                            padding: '3px 7px',
                            borderRadius: 5,
                            color: configuration.isActive ? '#166534' : '#64748b',
                            background: configuration.isActive ? '#dcfce7' : '#e2e8f0',
                            fontSize: 11,
                            fontWeight: 700,
                          }}>
                            {configuration.isActive ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td style={{ ...cellStyle, padding: '8px' }}>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                            <button
                              type="button"
                              onClick={() => startEditingConfiguration(configuration)}
                              disabled={saving}
                              style={{ ...packingInputStyle, minHeight: 30, padding: '4px 8px', color: '#334155', cursor: 'pointer' }}
                            >
                              Edit
                            </button>
                            {configuration.isActive && (
                              <button
                                type="button"
                                onClick={() => handleRemovePackConfiguration(configuration)}
                                disabled={saving}
                                style={{ ...packingInputStyle, minHeight: 30, padding: '4px 8px', borderColor: '#fecaca', color: '#b91c1c', cursor: 'pointer' }}
                              >
                                Remove Link
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {!visiblePackConfigurations.length && (
                    <tr>
                      <td style={{ ...cellStyle, padding: 12, color: '#64748b', fontSize: 13 }} colSpan="7">
                        No {showInactivePackConfigurations ? '' : 'active '}pack configurations match this search.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {activeTab === 'history' && (
        <section style={cardStyle}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', marginBottom: 12 }}>
            <h2 style={{ margin: 0, fontSize: 20 }}>Packing history</h2>
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search packing number, batch, product" style={{ ...inputStyle, maxWidth: 420 }} />
          </div>
          {loading ? <p>Loading packing history…</p> : (
            <div style={{ overflowX: 'auto' }}>
              <table style={tableStyle}>
                <thead><tr>{['Packing no.', 'Date', 'Source batch', 'Outputs', 'Status', 'Action'].map((heading) => <th key={heading} style={cellStyle}>{heading}</th>)}</tr></thead>
                <tbody>
                  {orders.filter((order) => !search || [
                    order.packingNumber,
                    order.sourceBatch?.batchNumber,
                    ...(order.outputs || []).map((output) => output.product?.name),
                  ].some((value) => String(value || '').toLowerCase().includes(search.toLowerCase()))).map((order) => (
                    <tr key={order.id}>
                      <td style={cellStyle}>{order.packingNumber}</td>
                      <td style={cellStyle}>{String(order.productionDate || '').slice(0, 10)}</td>
                      <td style={cellStyle}>{order.sourceBatch?.batchNumber || `Batch ${order.sourceProductBatchId}`}</td>
                      <td style={cellStyle}>
                        {(order.outputs || []).map((output) => (
                          <div key={output.id}>{productName(output.product)}: {output.quantity} {output.quantityUnit} · {output.batch?.batchNumber}</div>
                        ))}
                      </td>
                      <td style={cellStyle}>{order.status}</td>
                      <td style={cellStyle}>
                        {order.status === 'COMPLETED' && (
                          <button type="button" onClick={() => handleCancelOrder(order)} style={{ ...buttonStyle, background: '#b91c1c', minHeight: 34, padding: '6px 10px' }} disabled={saving}>
                            Reverse
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {!orders.length && <tr><td style={cellStyle} colSpan="6">No packing runs recorded yet.</td></tr>}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
