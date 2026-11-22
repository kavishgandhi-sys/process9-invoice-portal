
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "../services/api";
import { useAuth } from "../context/AuthContext";

const money = (value) =>
  Number(value || 0).toLocaleString("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2
  });

const styles = {
  page: { maxWidth: "1200px", margin: "0 auto", padding: "30px 20px" },
  header: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "16px", flexWrap: "wrap" },
  muted: { color: "#64748b", fontSize: "14px" },
  cards: { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: "16px", margin: "25px 0" },
  card: { background: "#fff", border: "1px solid #e2e8f0", borderRadius: "12px", padding: "20px" },
  tableWrap: { overflowX: "auto", background: "#fff", border: "1px solid #e2e8f0", borderRadius: "12px" },
  table: { width: "100%", borderCollapse: "collapse", minWidth: "750px" },
  th: { textAlign: "left", padding: "14px", background: "#f8fafc", color: "#475569", fontSize: "13px", borderBottom: "1px solid #e2e8f0" },
  td: { padding: "14px", borderBottom: "1px solid #e2e8f0", fontSize: "14px" },
  button: { background: "#1d4ed8", color: "#fff", border: 0, padding: "10px 16px", borderRadius: "8px", cursor: "pointer", textDecoration: "none", display: "inline-block" },
  input: { padding: "10px 12px", border: "1px solid #cbd5e1", borderRadius: "8px" },
  filters: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
    alignItems: "end",
    gap: "16px",
    margin: "22px 0 14px"
  },
  filterGroup: {
    display: "flex",
    flexDirection: "column",
    gap: "7px",
    minWidth: 0
  },
  filterLabel: {
    fontSize: "14px",
    fontWeight: 600,
    color: "#344054"
  },
  filterInput: {
    width: "100%",
    height: "44px",
    boxSizing: "border-box",
    padding: "0 12px",
    border: "1px solid #d0d5dd",
    borderRadius: "8px",
    background: "#fff",
    color: "#344054",
    fontSize: "14px",
    outline: "none"
  },
  resetButton: {
    height: "44px",
    padding: "0 20px",
    border: "1px solid #d0d5dd",
    borderRadius: "8px",
    background: "#fff",
    color: "#344054",
    fontWeight: 600,
    cursor: "pointer"
  }
};

export default function AccountsDashboard() {
  const { logout } = useAuth();

  const [invoices, setInvoices] = useState([]);
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [vendorSearch, setVendorSearch] = useState("");
  const [invoiceSearch, setInvoiceSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  async function loadInvoices(selectedMonth = month) {
    try {
      setLoading(true);
      setError("");

      const data = await apiRequest(
        `/accounts/dashboard?month=${selectedMonth}`,
        { method: "GET" }
      );

      setInvoices(data.invoices || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadInvoices(month);
  }, [month]);

  // Dashboard statistics remain based on all invoices
  const pending = invoices.filter(
    (invoice) => invoice.status === "forwarded_to_accounts"
  );

  const paid = invoices.filter(
    (invoice) => invoice.status === "paid"
  );

  const totalPending = pending.reduce(
    (sum, invoice) => sum + Number(invoice.total_amount || 0),
    0
  );

  // Apply filters only to the invoice table
  const filteredInvoices = invoices.filter((invoice) => {
    const matchesVendor = (invoice.vendor_name || "")
      .toLowerCase()
      .includes(vendorSearch.toLowerCase().trim());

    const matchesInvoice = (invoice.invoice_number || "")
      .toLowerCase()
      .includes(invoiceSearch.toLowerCase().trim());

    const matchesStatus =
      statusFilter === "all" || invoice.status === statusFilter;

    return matchesVendor && matchesInvoice && matchesStatus;
  });

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <div>
          <h1 style={{ margin: 0 }}>Accounts Dashboard</h1>
          <p style={styles.muted}>
            Review forwarded invoices and manage vendor payments.
          </p>
        </div>

        <button
          style={{ ...styles.button, background: "#475569" }}
          onClick={logout}
        >
          Logout
        </button>
      </div>

      {/* Existing Month Filter - unchanged */}
      <div style={{ marginTop: "25px" }}>
        <label style={{ display: "block", marginBottom: "8px", fontWeight: 600 }}>
          Filter by invoice month
        </label>
        <input
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          style={styles.input}
        />
      </div>

      {/* Dashboard Statistics */}
      <div style={styles.cards}>
        <div style={styles.card}>
          <p style={styles.muted}>Total Forwarded</p>
          <h2>{invoices.length}</h2>
        </div>

        <div style={styles.card}>
          <p style={styles.muted}>Pending Payments</p>
          <h2>{pending.length}</h2>
        </div>

        <div style={styles.card}>
          <p style={styles.muted}>Paid Invoices</p>
          <h2>{paid.length}</h2>
        </div>

        <div style={styles.card}>
          <p style={styles.muted}>Pending Invoice Amount</p>
          <h2 style={{ fontSize: "22px" }}>{money(totalPending)}</h2>
        </div>
      </div>

      <div style={styles.header}>
        <h2>Invoices</h2>
        <button
          style={{ ...styles.button, background: "#475569" }}
          onClick={() => loadInvoices()}
        >
          Refresh
        </button>
      </div>

      {/* New Filters */}
      <div style={styles.filters}>
        <div style={styles.filterGroup}>
          <label style={styles.filterLabel}>Vendor Name</label>
          <input
            type="text"
            placeholder="Search vendor name..."
            value={vendorSearch}
            onChange={(e) => setVendorSearch(e.target.value)}
            style={styles.filterInput}
          />
        </div>

        <div style={styles.filterGroup}>
          <label style={styles.filterLabel}>Invoice Number</label>
          <input
            type="text"
            placeholder="Search invoice number..."
            value={invoiceSearch}
            onChange={(e) => setInvoiceSearch(e.target.value)}
            style={styles.filterInput}
          />
        </div>

        <div style={styles.filterGroup}>
          <label style={styles.filterLabel}>Invoice Status</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={styles.filterInput}
          >
            <option value="all">All Statuses</option>
            <option value="forwarded_to_accounts">Forwarded to Accounts</option>
            <option value="paid">Paid</option>
          </select>
        </div>

        <button
          type="button"
          style={styles.resetButton}
          onClick={() => {
            setVendorSearch("");
            setInvoiceSearch("");
            setStatusFilter("all");
          }}
        >
          Reset Filters
        </button>
      </div>

      <p style={{ ...styles.muted, marginBottom: "16px" }}>
        Showing {filteredInvoices.length} of {invoices.length} invoices
      </p>

      {error && (
        <p style={{ color: "#dc2626", margin: "16px 0" }}>{error}</p>
      )}

      {loading ? (
        <p>Loading invoices...</p>
      ) : invoices.length === 0 ? (
        <div style={styles.card}>
          <p>No forwarded or paid invoices found for this month.</p>
        </div>
      ) : filteredInvoices.length === 0 ? (
        <div style={styles.card}>
          <p>No invoices found for the selected filters.</p>
        </div>
      ) : (
        <div style={styles.tableWrap}>
          <table style={styles.table}>
            <thead>
              <tr>
                <th style={styles.th}>Invoice Number</th>
                <th style={styles.th}>Vendor</th>
                <th style={styles.th}>Invoice Month</th>
                <th style={styles.th}>Amount</th>
                <th style={styles.th}>Status</th>
                <th style={styles.th}>Action</th>
              </tr>
            </thead>

            <tbody>
              {filteredInvoices.map((invoice) => (
                <tr key={invoice.id}>
                  <td style={styles.td}>
                    <strong>{invoice.invoice_number}</strong>
                  </td>

                  <td style={styles.td}>
                    {invoice.vendor_name}
                    <div style={styles.muted}>{invoice.vendor_email}</div>
                  </td>

                  <td style={styles.td}>
                    {invoice.invoice_month
                      ? new Date(invoice.invoice_month).toLocaleDateString(
                          "en-IN",
                          { month: "short", year: "numeric" }
                        )
                      : "-"}
                  </td>

                  <td style={styles.td}>
                    {money(invoice.total_amount)}
                  </td>

                  <td style={styles.td}>
                    <span
                      style={{
                        color: invoice.status === "paid" ? "#15803d" : "#b45309",
                        fontWeight: 600
                      }}
                    >
                      {invoice.status === "paid" ? "Paid" : "Pending Payment"}
                    </span>
                  </td>

                  <td style={styles.td}>
                    <Link
                      to={`/accounts/invoices/${invoice.id}`}
                      style={styles.button}
                    >
                      View Invoice
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
