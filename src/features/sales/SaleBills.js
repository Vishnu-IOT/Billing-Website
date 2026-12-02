/* ===== SALE BILLS — List View ===== */
import React, { useState, useMemo, useEffect } from "react";
import useSalesStore from "../../store/salesStore";
import useUIStore from "../../store/uiStore";
import {
  Button,
  EmptyState,
  PaymentBadge,
  ConfirmModal,
  ActionMenu,
  StatCard,
} from "../../components/ui";
import { DateRangeFilter } from "../../components/shared/DateRangeFilter";
import { useInfiniteScroll } from "../../hooks/useInfiniteScroll";
import { useToast } from "../../hooks/useToast";
import { formatCurrency } from "../../utils/currency";
import { formatDate } from "../../utils/date";
import { matchesSaleBillSearch } from "../../utils/saleBillSearch";
import { ToastContainer } from "../../components/ui";
import SaleBillForm from "./SaleBillForm";
import BillPreview from "../billing/BillPreview";
import ShareDocumentModal from "../../components/shared/ShareDocumentModal";
import "../../styles/bills.css";

const getBillPayableAmount = (bill) => {
  const payable = Number(bill?.finalPayableAmount);
  return Number.isFinite(payable) ? payable : Number(bill?.totalAmount) || 0;
};

const hasBillRedemptions = (bill) =>
  Number(bill?.returnCreditAmount || 0) > 0 ||
  Number(bill?.loyaltyRedemptionAmount || 0) > 0;

export default function SaleBills({ searchParams }) {
  const {
    saleBills,
    filter,
    dateRange,
    loadBills,
    deleteBill,
    setFilter,
    setDateRange,
  } = useSalesStore();
  const toast = useToast();

  const [view, setView] = useState("list"); // list | create | preview | edit
  const [previewBill, setPreviewBill] = useState(null);
  const [deleteId, setDeleteId] = useState(null);
  const [search, setSearch] = useState("");
  const [billingType, setBillingType] = useState("B2C");
  const [billID, setBillID] = useState(null);
  const [shareBill, setShareBill] = useState(null);

  const setHideSidebar = useUIStore((s) => s.setHideSidebar);

  useEffect(() => {
    setHideSidebar(view !== "list");

    return () => setHideSidebar(false);
  }, [view]);

  // salesStore is shared with other pages (Payment In/Out, Analytics, etc.)
  // that call loadBills() with their own params — whatever they last fetched
  // sits in the store until something else overwrites it. Without this,
  // navigating away and back to Sales showed whatever the last visited page
  // had triggered instead of the current month. Reassert current month
  // every time this page mounts, rather than trusting shared store state.
  useEffect(() => {
    const range = getCurrentMonthRange();
    setFilter("thisMonth");
    setDateRange(range);
    loadBills("thisMonth", range);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Handle searchParams from Sidebar sub-menu */
  useEffect(() => {
    if (!searchParams) return;
    const type = searchParams.get("type");
    if (type === "B2B" || type === "B2C") {
      setBillingType(type);
      setView("create");
    }
  }, [searchParams]);

  const filtered = useMemo(() => {
    return saleBills.filter((bill) => matchesSaleBillSearch(bill, search));
  }, [saleBills, search]);

  const { visible, hasMore, sentinelRef, containerRef, total, shown } = useInfiniteScroll(filtered, 20);

  // const PAGE_SIZE = 10;

  // const filtered = useMemo(() => {
  //   const q = search.toLowerCase();

  //   return displayedBills.filter(
  //     (b) =>
  //       !q ||
  //       b.Party?.name?.toLowerCase().includes(q) ||
  //       b.invoiceNumber?.toLowerCase().includes(q),
  //   );
  // }, [displayedBills, search]);

  // useEffect(() => {
  //   loadInitialBills();
  // }, [filter, dateRange]);

  // async function loadInitialBills() {
  //   try {
  //     setLoadingMore(true);

  //     const result = await loadBills(filter, dateRange, {
  //       page: 1,
  //       limit: PAGE_SIZE,
  //     });

  //     console.log(result);

  //     const bills = result?.data || result || [];

  //     setDisplayedBills(bills);
  //     setPage(1);
  //     setHasMore(bills.length === PAGE_SIZE);
  //   } catch (error) {
  //     console.error("Failed to load invoices", error);
  //   } finally {
  //     setLoadingMore(false);
  //   }
  // }

  // async function loadMoreBills() {
  //   if (loadingMore || !hasMore) return;

  //   try {
  //     setLoadingMore(true);

  //     const nextPage = page + 1;

  //     const result = await loadBills(filter, dateRange, {
  //       page: nextPage,
  //       limit: PAGE_SIZE,
  //     });

  //     const newBills = result?.data || result || [];

  //     if (newBills.length === 0) {
  //       setHasMore(false);
  //       return;
  //     }

  //     setDisplayedBills((prev) => [...prev, ...newBills]);
  //     setPage(nextPage);

  //     if (newBills.length < PAGE_SIZE) {
  //       setHasMore(false);
  //     }
  //   } catch (error) {
  //     console.error("Failed to load more invoices", error);
  //   } finally {
  //     setLoadingMore(false);
  //   }
  // }

  // useEffect(() => {
  //   function handleScroll() {
  //     const scrollTop = window.scrollY;
  //     const windowHeight = window.innerHeight;
  //     const documentHeight = document.documentElement.scrollHeight;

  //     if (scrollTop + windowHeight >= documentHeight - 300) {
  //       loadMoreBills();
  //     }
  //   }

  //   window.addEventListener("scroll", handleScroll);

  //   return () => {
  //     window.removeEventListener("scroll", handleScroll);
  //   };
  // }, [page, hasMore, loadingMore, filter, dateRange]);

  const totalSales = saleBills.reduce(
    (s, b) => s + getBillPayableAmount(b),
    0,
  );
  const unpaidCount = saleBills.filter(
    (b) => b.paymentStatus?.toLowerCase() === "unpaid",
  ).length;

  async function applyFilter() {
    await loadBills(filter, dateRange);
  }

  function getCurrentMonthRange() {
    const today = new Date();

    const format = (date) => {
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, "0");
      const day = String(date.getDate()).padStart(2, "0");

      return `${year}-${month}-${day}`;
    };

    return {
      startDate: format(new Date(today.getFullYear(), today.getMonth(), 1)),
      endDate: format(new Date(today.getFullYear(), today.getMonth() + 1, 0)),
    };
  }

  async function clearFilter() {
    const range = getCurrentMonthRange();

    setFilter("thisMonth");
    setDateRange(range);

    await loadBills("thisMonth", range);
  }

  async function handleDelete() {
    try {
      await deleteBill(deleteId);
      toast.success("Invoice deleted");
    } catch (error) {
      toast.error(error.message || "Failed to cancel sales invoice");
    } finally {
      setDeleteId(null);
    }
  }

  if (view === "preview" && previewBill) {
    return (
      <BillPreview
        bill={previewBill}
        billType="SALE"
        onBack={() => setView("list")}
      />
    );
  }
  if (view === "create") {
    return (
      <SaleBillForm
        billingType={billingType}
        onBack={() => setView("list")}
        onSaved={(createdRecord) => {
          console.log(createdRecord);
          if (billingType === "B2B" && createdRecord?.id) {
            const fullBill = useSalesStore
              .getState()
              .saleBills.find((b) => String(b.id) === String(createdRecord.id));

            if (fullBill) {
              setPreviewBill(fullBill);
              setView("preview");
              return;
            }
          }
          setView("list");
          loadBills();
        }}
      />
    );
  }
  if (view === "edit") {
    return (
      <SaleBillForm
        billingType={billingType}
        editMode={true}
        billId={billID}
        onBack={() => setView("list")}
        onSaved={() => {
          setView("list");
          loadBills();
        }}
      />
    );
  }

  return (
    <div
      style={{ display: "flex", flexDirection: "column", gap: "var(--sp-5)" }}
    >
      <ToastContainer toasts={toast.toasts} />
      <ConfirmModal
        open={!!deleteId}
        onClose={() => setDeleteId(null)}
        onConfirm={handleDelete}
        title="Delete Invoice?"
        message="This action cannot be undone."
      />
      <ShareDocumentModal
        open={!!shareBill}
        onClose={() => setShareBill(null)}
        bill={shareBill}
        party={shareBill?.Party}
        channel="whatsapp"
      />

      {/* Header */}
      <div className="page-header">
        <div className="page-header__left">
          <h1>Sale Invoices</h1>
          <p className="page-header__sub">Manage your B2B and B2C sales</p>
        </div>
        <div className="page-header__actions">
          <Button
            variant="outline"
            onClick={() => {
              setBillingType("B2B");
              setView("create");
            }}
          >
            + B2B Invoice
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              setBillingType("B2C");
              setView("create");
            }}
          >
            + B2C Invoice
          </Button>
        </div>
      </div>

      {/* Date Filter */}
      <DateRangeFilter
        filter={filter}
        dateRange={dateRange}
        onFilterChange={setFilter}
        onDateChange={setDateRange}
        onApply={applyFilter}
        onClear={clearFilter}
      />

      {/* Stats */}
      <div className="stat-grid">
        <StatCard
          label="Total Sales"
          value={formatCurrency(totalSales)}
          icon="📊"
          color="blue"
          sub={`${saleBills.length} invoices`}
        />
        <StatCard
          label="Pending"
          value={`${unpaidCount}`}
          icon="⏳"
          color="amber"
          sub="Unpaid invoices"
        />
      </div>

      {/* Search */}
      <div
        style={{ display: "flex", gap: "var(--sp-3)", alignItems: "center" }}
      >
        <div className="search-bar" style={{ flex: 1 }}>
          <span className="search-bar__icon">🔍</span>
          <input
            placeholder="Search by party, customer name/phone, or invoice no…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <EmptyState
          icon="🧾"
          title="No invoices found"
          description="Try adjusting the date filter or create a new invoice."
          action={
            <Button variant="primary" onClick={() => setView("create")}>
              + New Invoice
            </Button>
          }
        />
      ) : (
        <div
          className="table-wrapper"
          ref={containerRef}
          style={{ maxHeight: "65vh", overflowY: "auto" }}
        >
          {/* Desktop */}
          <div className="table-desktop-only">
            <table className="data-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Invoice No</th>
                  <th>Date</th>
                  <th>Party</th>
                  <th>Type</th>
                  <th className="text-right">Amount Due</th>
                  <th>Status</th>
                  <th className="text-center">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((bill, i) => (
                  <tr key={bill.id || bill._id}>
                    <td
                      style={{
                        color: "var(--text-muted)",
                        fontSize: "var(--fs-xs)",
                      }}
                    >
                      {i + 1}
                    </td>
                    <td
                      style={{
                        fontWeight: 600,
                        color: "var(--primary)",
                        fontFamily: "monospace",
                        fontSize: "var(--fs-xs)",
                      }}
                    >
                      {bill.invoiceNumber}
                    </td>
                    <td>{formatDate(bill.saleDate)}</td>
                    <td style={{ fontWeight: 500 }}>
                      {bill.Party?.name
                        ? bill.Party?.name
                        : bill.Customer?.name || "-"}
                    </td>
                    <td>
                      <span className="badge badge--sale">
                        {bill.bill_type || "B2C"}
                      </span>
                    </td>
                    <td className="text-right" style={{ fontWeight: 700 }}>
                      <div>{formatCurrency(getBillPayableAmount(bill))}</div>
                      {hasBillRedemptions(bill) && (
                        <small style={{ color: "var(--text-muted)", fontWeight: 400 }}>
                          Invoice total {formatCurrency(bill.totalAmount)}
                        </small>
                      )}
                    </td>
                    <td>
                      <PaymentBadge status={bill.paymentStatus} />
                    </td>
                    <td className="text-center">
                      <ActionMenu
                        trigger={
                          <Button variant="ghost" size="sm">
                            ⋯
                          </Button>
                        }
                        items={[
                          {
                            label: "Preview & Print",
                            icon: "👁",
                            onClick: () => {
                              setPreviewBill(bill);
                              setView("preview");
                            },
                          },
                          // {
                          //   label: 'Print',
                          //   icon: '🖨️',
                          //   onClick: () => {
                          //     setPreviewBill(bill);
                          //     setView('preview');
                          //   },
                          // },
                          {
                            label: "Share via WhatsApp",
                            icon: "💬",
                            onClick: () => setShareBill(bill),
                          },
                          {
                            label: "Edit",
                            icon: "✏️",
                            onClick: () => {
                              setView("edit");
                              setBillID(bill.id || bill._id);
                              setBillingType(bill.bill_type);
                              // window.location.hash = `sales/edit/${bill.id || bill._id}?type=${bill.bill_type || 'B2C'}`;
                            },
                          },
                          {
                            label: "Delete",
                            icon: "🗑",
                            danger: true,
                            onClick: () => setDeleteId(bill.id || bill._id),
                          },
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div
            className="bill-cards-list"
            style={{ padding: "var(--sp-4)", display: "none" }}
            id="mobile-bills"
          >
            {visible.map((bill) => (
              <div key={bill.id} className="bill-card-mobile">
                <div className="bill-card-mobile__row">
                  <span
                    style={{
                      fontWeight: 700,
                      color: "var(--primary)",
                      fontFamily: "monospace",
                    }}
                  >
                    {bill.invoiceNumber}
                  </span>
                  <PaymentBadge status={bill.paymentStatus} />
                </div>
                <div className="bill-card-mobile__row">
                  <span className="bill-card-mobile__label">
                    {bill.Party?.name}
                  </span>
                  <span style={{ fontWeight: 700 }}>
                    {formatCurrency(getBillPayableAmount(bill))}
                  </span>
                </div>
                {hasBillRedemptions(bill) && (
                  <div className="bill-card-mobile__row">
                    <span className="bill-card-mobile__label">Invoice total</span>
                    <span>{formatCurrency(bill.totalAmount)}</span>
                  </div>
                )}
                <div className="bill-card-mobile__row">
                  <span className="bill-card-mobile__label">
                    {formatDate(bill.saleDate)}
                  </span>
                  <div style={{ display: "flex", gap: 8 }}>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setPreviewBill(bill);
                        setView("preview");
                      }}
                    >
                      View
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setShareBill(bill)}
                    >
                      💬 Share
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setView("edit");
                        setBillID(bill.id || bill._id);
                        setBillingType(bill.bill_type);
                        // window.location.hash = `sales/edit/${bill.id || bill._id}?type=${bill.bill_type || 'B2C'}`;
                      }}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="danger-outline"
                      size="sm"
                      onClick={() => setDeleteId(bill.id || bill._id)}
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div
            ref={sentinelRef}
            style={{
              textAlign: "center",
              padding: "20px",
              color: "var(--text-muted)",
              fontSize: "var(--fs-sm)",
            }}
          >
            {hasMore
              ? `Showing ${shown} of ${total} — scroll for more…`
              : total > 0
                ? `Showing all ${total} invoices`
                : null}
          </div>
        </div>
      )}

      <style>{`@media(max-width:767px){.table-desktop-only{display:none!important}#mobile-bills{display:flex!important;flex-direction:column}}`}</style>
    </div>
  );
}
