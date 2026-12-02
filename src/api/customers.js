import { axios, BASE_URL, getAuthHeaders } from './client';

export async function fetchCusotmersAPI() {
  try {
    const response = await axios.get(
      `${BASE_URL}/customers/get-Cusotmer`,
      getAuthHeaders()
    );
    return response.data;
  } catch (err) {
    alert(err);
  }
}

export async function fetchCustomerByPhoneAPI(phone) {
  try {
    const response = await axios.get(`${BASE_URL}/customers/by-phone`, {
      params: { phone },
      ...getAuthHeaders(),
    });
    return response.data?.data ?? null;
  } catch (err) {
    console.error('Failed to look up customer by phone:', err);
    throw new Error(err.response?.data?.message || 'Failed to look up customer');
  }
}

export async function searchCustomersByPhonePrefixAPI(prefix) {
  const response = await axios.get(`${BASE_URL}/customers/search-by-phone`, {
    params: { prefix },
    ...getAuthHeaders(),
  });
  return response.data?.data ?? [];
}
