import useSalesStore from './salesStore';
import { fetchSaleBillsAPI } from '../api';

jest.mock('../api', () => ({
  fetchSaleBillsByDateAPI: jest.fn(),
  fetchSaleBillsAPI: jest.fn(),
  addSaleBillAPI: jest.fn(),
  deleteSaleBillAPI: jest.fn(),
  updatePaymentInAPI: jest.fn(),
  updateSaleBillAPI: jest.fn(),
}));

jest.mock('./refreshProductsAfterInventoryChange', () => ({
  refreshProductsAfterInventoryChange: jest.fn(),
}));

describe('sales bill loading errors', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useSalesStore.setState({ error: null, loading: false });
  });

  test('shows the backend error message instead of Axios status text', async () => {
    fetchSaleBillsAPI.mockRejectedValue({
      message: 'Request failed with status code 500',
      response: { data: { message: 'Database query failed: unknown column' } },
    });

    await useSalesStore.getState().loadAllBills();

    expect(useSalesStore.getState().error).toBe(
      'Database query failed: unknown column',
    );
    expect(useSalesStore.getState().loading).toBe(false);
  });
});
