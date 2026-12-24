import React, { useCallback, useEffect, useState } from 'react';
import {
  FiCheckCircle,
  FiChevronRight,
  FiClock,
  FiCreditCard,
  FiDollarSign,
  FiFileText,
  FiPhone,
  FiRefreshCw,
  FiSearch,
  FiUser,
} from 'react-icons/fi';
import {
  Button,
  Modal,
  PaymentBadge,
  StatCard,
  ToastContainer,
} from '../../components/ui';
import { useDebounce } from '../../hooks/useDebounce';
import { useToast } from '../../hooks/useToast';
import { formatCurrency } from '../../utils/currency';
import { formatDate } from '../../utils/date';
import {
  fetchB2CCreditAccountsAPI,
  fetchB2CCustomerCreditLedgerAPI,
  recordB2CCreditPaymentAPI,
} from '../../api/payments';
import '../../styles/b2c-credit.css';

const makeIdempotencyKey = () => (
  window.crypto?.randomUUID?.() ||
  `b2c-${Date.now()}-${Math.random().toString(36).slice(2)}`
);

const EMPTY_PAYMENT = {
  amount: '',
  paymentMode: 'Cash',
  referenceNo: '',
  notes: '',
};

export default function B2CCredit() {
  const { toasts, error: toastError, success: toastSuccess } = useToast();
  const [accounts, setAccounts] = useState([]);
  const [summary, setSummary] = useState({
    totalOutstanding: 0,
    customerCount: 0,
    openInvoiceCount: 0,
  });
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 250);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState(null);
  const [ledger, setLedger] = useState(null);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [payment, setPayment] = useState(EMPTY_PAYMENT);
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [saving, setSaving] = useState(false);

  const loadAccounts = useCallback(async (query = '') => {
    setLoading(true);
    setLoadError('');
    try {
      const result = await fetchB2CCreditAccountsAPI(query);
      setAccounts(result?.data?.accounts || []);
      setSummary(result?.data?.summary || {
        totalOutstanding: 0,
        customerCount: 0,
        openInvoiceCount: 0,
      });
    } catch (error) {
      const message = error.response?.data?.message || error.message || 'Unable to load B2C balances';
      setLoadError(message);
      toastError(message);
    } finally {
      setLoading(false);
    }
  }, [toastError]);

  const loadLedger = useCallback(async (customerId) => {
    if (!customerId) {
      setLedger(null);
      return;
    }
    setLedger(null);
    setLedgerLoading(true);
    try {
      const result = await fetchB2CCustomerCreditLedgerAPI(customerId);
      setLedger(result?.data || null);
    } catch (error) {
      toastError(error.response?.data?.message || error.message || 'Unable to load customer ledger');
    } finally {
      setLedgerLoading(false);
    }
  }, [toastError]);

  useEffect(() => {
    loadAccounts(debouncedSearch);
  }, [debouncedSearch, loadAccounts]);

  useEffect(() => {
    if (selectedCustomerId) loadLedger(selectedCustomerId);
  }, [selectedCustomerId, loadLedger]);

  const openPayment = (invoice) => {
    setSelectedInvoice(invoice);
    setPayment({ ...EMPTY_PAYMENT, amount: String(invoice.balanceDue) });
    setIdempotencyKey(makeIdempotencyKey());
  };

  const closePayment = () => {
    if (saving) return;
    setSelectedInvoice(null);
    setPayment(EMPTY_PAYMENT);
    setIdempotencyKey('');
  };

  const submitPayment = async (event) => {
    event.preventDefault();
    const amount = Number(payment.amount);
    if (!selectedInvoice || !Number.isFinite(amount) || amount <= 0) {
      toastError('Enter a repayment amount greater than zero');
      return;
    }
    if (amount > Number(selectedInvoice.balanceDue)) {
      toastError('Repayment cannot exceed the invoice balance');
      return;
    }

    setSaving(true);
    try {
      await recordB2CCreditPaymentAPI(selectedInvoice.id, {
        ...payment,
        amount,
        paymentDate: new Date().toISOString(),
        idempotencyKey,
      });
      toastSuccess('Customer repayment recorded');
      setSelectedInvoice(null);
      setPayment(EMPTY_PAYMENT);
      setIdempotencyKey('');
      await Promise.all([
        loadAccounts(debouncedSearch),
        loadLedger(selectedCustomerId),
      ]);
    } catch (error) {
      toastError(error.response?.data?.message || error.message || 'Unable to record repayment');
    } finally {
      setSaving(false);
    }
  };

  const selectedAccount = accounts.find(
    (account) => Number(account.id) === Number(selectedCustomerId),
  );
  const customer = ledger?.customer || selectedAccount;
  const outstanding = ledger?.invoices
    ? ledger.invoices.reduce((total, invoice) => total + Number(invoice.balanceDue || 0), 0)
    : Number(selectedAccount?.totalOutstanding || 0);
  const openInvoiceCount = ledger?.invoices
    ? ledger.invoices.filter((invoice) => Number(invoice.balanceDue) > 0).length
    : Number(selectedAccount?.openInvoiceCount || 0);

  const customerInitials = (name) => String(name || 'Customer')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join('')
    .toUpperCase();

  return (
    <div className="b2c-credit">
      <ToastContainer toasts={toasts} />

      <header className="b2c-credit__hero">
        <div>
          <div className="b2c-credit__eyebrow">
            <FiCreditCard aria-hidden="true" />
            <span>Customer collections</span>
          </div>
          <h1>B2C Customer Credit</h1>
          <p>Track outstanding invoices and record repayments. B2B receipts stay in Payment In.</p>
        </div>
        <Button
          variant="secondary"
          icon={<FiRefreshCw />}
          onClick={() => loadAccounts(debouncedSearch)}
          disabled={loading}
          aria-label="Refresh customer balances"
        >
          Refresh
        </Button>
      </header>

      <div className="b2c-credit__stats stat-grid">
        <StatCard
          label="Total outstanding"
          value={formatCurrency(summary.totalOutstanding)}
          icon={<FiDollarSign />}
          color="amber"
          sub="Across all B2C accounts"
        />
        <StatCard
          label="Customers owing"
          value={summary.customerCount}
          icon={<FiUser />}
          color="blue"
          sub="With an unpaid balance"
        />
        <StatCard
          label="Open invoices"
          value={summary.openInvoiceCount}
          icon={<FiFileText />}
          color="green"
          sub="Awaiting collection"
        />
      </div>

      <div className="b2c-credit__workspace">
        <section className="b2c-credit__panel b2c-credit__accounts">
          <div className="b2c-credit__panel-heading">
            <div>
              <h2>Customers</h2>
              <p>{summary.customerCount} accounts with a balance</p>
            </div>
            <span className="b2c-credit__count">{accounts.length}</span>
          </div>
          <div className="b2c-credit__search">
            <label className="b2c-credit__sr-only" htmlFor="b2c-credit-search">Search customers</label>
            <FiSearch aria-hidden="true" />
            <input
              id="b2c-credit-search"
              placeholder="Search name or phone"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            {search && (
              <button type="button" onClick={() => setSearch('')} aria-label="Clear customer search">
                ×
              </button>
            )}
          </div>
          {loadError && (
            <div role="alert" className="b2c-credit__error">
              {loadError}
            </div>
          )}
          <div className="b2c-credit__customer-list">
            {loading ? (
              <div className="b2c-credit__state">
                <span className="b2c-credit__spinner" />
                <span>Loading customer balances…</span>
              </div>
            ) : accounts.length === 0 ? (
              <div className="b2c-credit__state">
                <span className="b2c-credit__empty-icon"><FiCheckCircle /></span>
                <strong>All caught up</strong>
                <span>
                  {search ? 'No matching customer accounts.' : 'No B2C customer balances are outstanding.'}
                </span>
              </div>
            ) : accounts.map((account) => {
              const isSelected = Number(selectedCustomerId) === Number(account.id);
              return (
                <button
                  type="button"
                  key={account.id}
                  className={`b2c-credit__customer${isSelected ? ' is-selected' : ''}`}
                  onClick={() => setSelectedCustomerId(account.id)}
                  aria-pressed={isSelected}
                >
                  <span className="b2c-credit__avatar">{customerInitials(account.name)}</span>
                  <span className="b2c-credit__customer-main">
                    <strong>{account.name || 'Customer'}</strong>
                    <small><FiPhone aria-hidden="true" /> {account.phone || 'No phone number'}</small>
                    <span>{account.openInvoiceCount} open {account.openInvoiceCount === 1 ? 'invoice' : 'invoices'}</span>
                  </span>
                  <span className="b2c-credit__customer-balance">
                    <strong>{formatCurrency(account.totalOutstanding)}</strong>
                    <small>Due</small>
                  </span>
                  <FiChevronRight className="b2c-credit__customer-arrow" aria-hidden="true" />
                </button>
              );
            })}
          </div>
        </section>

        <section className="b2c-credit__panel b2c-credit__ledger" aria-live="polite">
          {customer ? (
            <>
              <header className="b2c-credit__ledger-header">
                <div className="b2c-credit__identity">
                  <span className="b2c-credit__avatar b2c-credit__avatar--large">
                    {customerInitials(customer.name)}
                  </span>
                  <div>
                    <span className="b2c-credit__section-label">Customer account</span>
                    <h2>{customer.name || 'Customer'}</h2>
                    <p><FiPhone aria-hidden="true" /> {customer.phone || 'No phone number'}</p>
                  </div>
                </div>
                <div className="b2c-credit__outstanding">
                  <span>Outstanding balance</span>
                  <strong>{formatCurrency(outstanding)}</strong>
                </div>
              </header>

              <div className="b2c-credit__ledger-stats">
                <div>
                  <span>Open invoices</span>
                  <strong>{openInvoiceCount}</strong>
                </div>
                <div>
                  <span>Invoices on account</span>
                  <strong>{ledger?.invoices?.length || 0}</strong>
                </div>
                <div>
                  <span>Total repayments</span>
                  <strong>{ledger?.payments?.length || 0}</strong>
                </div>
              </div>

              {ledgerLoading ? (
                <div className="b2c-credit__state b2c-credit__state--inline">
                  <span className="b2c-credit__spinner" />
                  <span>Loading account activity…</span>
                </div>
              ) : ledger ? (
                <>
                  <section className="b2c-credit__table-section">
                    <div className="b2c-credit__section-heading">
                      <div>
                        <h3>Invoices</h3>
                        <p>Choose an open invoice to record a repayment.</p>
                      </div>
                      <span className="b2c-credit__section-count">{ledger.invoices.length}</span>
                    </div>
                    <div className="b2c-credit__table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Invoice</th>
                            <th>Date</th>
                            <th>Total</th>
                            <th>Paid</th>
                            <th>Balance</th>
                            <th>Status</th>
                            <th><span className="b2c-credit__sr-only">Action</span></th>
                          </tr>
                        </thead>
                        <tbody>
                          {ledger.invoices.length === 0 ? (
                            <tr><td colSpan={7} className="b2c-credit__table-empty">No invoices found.</td></tr>
                          ) : ledger.invoices.map((invoice) => (
                            <tr key={invoice.id}>
                              <td className="b2c-credit__invoice-number">{invoice.invoiceNumber || `#${invoice.id}`}</td>
                              <td>{formatDate(invoice.saleDate)}</td>
                              <td>{formatCurrency(invoice.totalAmount)}</td>
                              <td>{formatCurrency(invoice.amountPaid)}</td>
                              <td className={invoice.balanceDue > 0 ? 'b2c-credit__due-cell' : ''}>
                                {formatCurrency(invoice.balanceDue)}
                              </td>
                              <td><PaymentBadge status={invoice.paymentStatus} /></td>
                              <td>
                                {invoice.balanceDue > 0 && (
                                  <Button size="sm" onClick={() => openPayment(invoice)}>
                                    Record payment
                                  </Button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  <section className="b2c-credit__table-section b2c-credit__history">
                    <div className="b2c-credit__section-heading">
                      <div>
                        <h3><FiClock aria-hidden="true" /> Repayment history</h3>
                        <p>Receipts recorded against this customer’s B2C invoices.</p>
                      </div>
                      <span className="b2c-credit__section-count">{ledger.payments.length}</span>
                    </div>
                    <div className="b2c-credit__table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Date</th>
                            <th>Invoice</th>
                            <th>Method</th>
                            <th>Reference / note</th>
                            <th className="text-right">Amount</th>
                          </tr>
                        </thead>
                        <tbody>
                          {ledger.payments.length === 0 ? (
                            <tr><td colSpan={5} className="b2c-credit__table-empty">Repayments will appear here once recorded.</td></tr>
                          ) : ledger.payments.map((entry) => (
                            <tr key={entry.id}>
                              <td>{formatDate(entry.paymentDate)}</td>
                              <td className="b2c-credit__invoice-number">{entry.invoiceNumber || `#${entry.saleId}`}</td>
                              <td>{entry.paymentMode}</td>
                              <td className="b2c-credit__note">
                                {[entry.referenceNo, entry.notes].filter(Boolean).join(' · ') || '—'}
                              </td>
                              <td className="text-right b2c-credit__payment-amount">
                                {formatCurrency(entry.amount)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </>
              ) : null}
            </>
          ) : (
            <div className="b2c-credit__detail-empty">
              <span><FiUser aria-hidden="true" /></span>
              <h2>Select a customer</h2>
              <p>Choose an account to see its outstanding invoices and repayment history.</p>
            </div>
          )}
        </section>
      </div>

      <Modal
        open={Boolean(selectedInvoice)}
        onClose={closePayment}
        title={`Record repayment · ${selectedInvoice?.invoiceNumber || ''}`}
        footer={(
          <>
            <Button variant="secondary" onClick={closePayment} disabled={saving}>Cancel</Button>
            <Button variant="primary" loading={saving} onClick={submitPayment}>Save repayment</Button>
          </>
        )}
      >
        {selectedInvoice && (
          <form onSubmit={submitPayment} className="b2c-credit__payment-form">
            <div className="b2c-credit__payment-callout">
              <span>Outstanding on this invoice</span>
              <strong>{formatCurrency(selectedInvoice.balanceDue)}</strong>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="b2c-payment-amount">Amount received</label>
              <input
                id="b2c-payment-amount"
                className="form-input"
                type="number"
                min="0.01"
                max={selectedInvoice.balanceDue}
                step="0.01"
                value={payment.amount}
                onChange={(event) => setPayment({ ...payment, amount: event.target.value })}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="b2c-payment-mode">Payment method</label>
              <select
                id="b2c-payment-mode"
                className="form-input"
                value={payment.paymentMode}
                onChange={(event) => setPayment({ ...payment, paymentMode: event.target.value })}
              >
                {['Cash', 'UPI', 'Card', 'Bank Transfer', 'Cheque', 'Other'].map((method) => (
                  <option key={method} value={method}>{method}</option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="b2c-payment-reference">Reference</label>
              <input
                id="b2c-payment-reference"
                className="form-input"
                value={payment.referenceNo}
                onChange={(event) => setPayment({ ...payment, referenceNo: event.target.value })}
                maxLength={255}
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="b2c-payment-notes">Repayment note</label>
              <textarea
                id="b2c-payment-notes"
                className="form-input"
                rows={3}
                value={payment.notes}
                onChange={(event) => setPayment({ ...payment, notes: event.target.value })}
                maxLength={2000}
              />
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
