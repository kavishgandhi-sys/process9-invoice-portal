
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { apiRequest } from "../services/api";
import { useAuth } from "../context/AuthContext";

function formatMoney(value) {
    return new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        minimumFractionDigits: 2
    }).format(Number(value || 0));
}

function formatDateTime(value) {
    if (!value) return "Pending";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "Pending";

    return new Intl.DateTimeFormat("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true
    }).format(date);
}

function PMDashboard() {
    const { user, logout } = useAuth();
    const navigate = useNavigate();

    const [month, setMonth] = useState(
        new Date().toISOString().slice(0, 7)
    );

    const [vendors, setVendors] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [vendorSearch, setVendorSearch] = useState("");
    const [invoiceSearch, setInvoiceSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState("all");

    useEffect(() => {
        const loadDashboard = async () => {
            setLoading(true);
            setError("");

            try {
                const data = await apiRequest(
                    `/pm/dashboard?month=${month}`
                );

                setVendors(
                    Array.isArray(data.vendors) ? data.vendors : []
                );
            } catch (err) {
                setError(err.message);
            } finally {
                setLoading(false);
            }
        };

        loadDashboard();
    }, [month]);

    const handleLogout = () => {
        logout();
        navigate("/login", { replace: true });
    };

    const submittedCount = vendors.filter(
        vendor => (vendor.invoices || []).length > 0
    ).length;

    const notSubmittedCount = vendors.length - submittedCount;

    const pendingCount = vendors.reduce(
        (total, vendor) =>
            total +
            (vendor.invoices || []).filter(invoice =>
                ["submitted", "under_review", "resubmitted"].includes(invoice.status)
            ).length,
        0
    );

    const tableRows = vendors.flatMap(vendor => {
        const invoices = vendor.invoices || [];

        if (invoices.length === 0) {
            return [{
                vendor,
                invoice: null,
                key: `vendor-${vendor.vendorId}`
            }];
        }

        return invoices.map(invoice => ({
            vendor,
            invoice,
            key: `invoice-${invoice.id}`
        }));
    });

    const filteredTableRows = tableRows.filter(({ vendor, invoice }) => {
        const matchesVendor = (vendor.vendorName || "")
            .toLowerCase()
            .includes(vendorSearch.toLowerCase().trim());

        const matchesInvoice = (invoice?.invoiceNumber || "")
            .toLowerCase()
            .includes(invoiceSearch.toLowerCase().trim());

        const invoiceStatus = invoice?.status || "not_submitted";

        const matchesStatus =
            statusFilter === "all" || invoiceStatus === statusFilter;

        return matchesVendor && matchesInvoice && matchesStatus;
    });

    return (
        <div className="dashboard-page">

            <aside className="dashboard-sidebar">
                <div className="brand">
    <img
        src="/process9-logo.webp"
        alt="Process9"
        style={{
            width: "100%",
            maxWidth: "290px",
            height: "auto",
            objectFit: "contain",
            background: "#ffffff",
            borderRadius: "8px",
            padding: "8px",
            boxSizing: "border-box"
        }}
    />
</div>

                <p className="sidebar-label">WORKSPACE</p>
                <div className="sidebar-link active">PM Dashboard</div>
            </aside>

            <main className="dashboard-main">

                <header className="dashboard-header">
                    <div>
                        <h2>Project Manager Dashboard</h2>
                        <p className="muted">
                            Welcome, {user.fullName}
                        </p>
                    </div>

                    <button
                        className="secondary-button"
                        onClick={handleLogout}
                    >
                        Logout
                    </button>
                </header>

                <section className="welcome-card">
                    <span className="eyebrow">MONTHLY OVERVIEW</span>
                    <h1>Vendor Invoice Management</h1>
                    <p>
                        View all registered vendors and review their monthly invoices.
                    </p>

                    <div className="field pm-month-field">
                        <label>Select Billing Month</label>
                        <input
                            type="month"
                            value={month}
                            onChange={e => setMonth(e.target.value)}
                        />
                    </div>
                </section>

                <section className="dashboard-cards">
                    <div className="stat-card">
                        <p>Total Registered Vendors</p>
                        <h2>{vendors.length}</h2>
                    </div>

                    <div className="stat-card">
                        <p>Vendors Submitted</p>
                        <h2>{submittedCount}</h2>
                    </div>

                    <div className="stat-card">
                        <p>Not Submitted</p>
                        <h2>{notSubmittedCount}</h2>
                    </div>

                    <div className="stat-card">
                        <p>Pending Review</p>
                        <h2>{pendingCount}</h2>
                    </div>
                </section>

                <section className="empty-section">
                    <div className="invoice-section-heading">
                        <h3>All Registered Vendors</h3>
                        <span className="muted">
                            Billing Month: {month}
                        </span>
                    </div>

                    <div className="invoice-filters pm-invoice-filters">

                        <div>
                            <label>Vendor Name</label>
                            <input
                                type="text"
                                placeholder="Search vendor name..."
                                value={vendorSearch}
                                onChange={e => setVendorSearch(e.target.value)}
                            />
                        </div>

                        <div>
                            <label>Invoice Number</label>
                            <input
                                type="text"
                                placeholder="Search invoice number..."
                                value={invoiceSearch}
                                onChange={e => setInvoiceSearch(e.target.value)}
                            />
                        </div>

                        <div>
                            <label>Invoice Status</label>
                            <select
                                value={statusFilter}
                                onChange={e => setStatusFilter(e.target.value)}
                            >
                                <option value="all">All Statuses</option>
                                <option value="not_submitted">Not Submitted</option>
                                <option value="submitted">Submitted</option>
                                <option value="under_review">Under Review</option>
                                <option value="correction_required">Correction Required</option>
                                <option value="resubmitted">Resubmitted</option>
                                <option value="approved">Approved</option>
                                <option value="forwarded_to_accounts">Forwarded to Accounts</option>
                                <option value="paid">Paid</option>
                            </select>
                        </div>

                        <button
                            type="button"
                            className="secondary-button"
                            onClick={() => {
                                setVendorSearch("");
                                setInvoiceSearch("");
                                setStatusFilter("all");
                            }}
                        >
                            Reset Filters
                        </button>

                    </div>

                    <p className="muted">
                        Showing {filteredTableRows.length} of {tableRows.length} records
                    </p>

                    {error && (
                        <div className="error-message">{error}</div>
                    )}

                    {loading ? (
                        <p className="muted">Loading vendor records...</p>
                    ) : vendors.length === 0 ? (
                        <p className="muted">
                            No vendor accounts have been registered yet.
                        </p>
                    ) : (
                        <div className="invoice-table-wrap pm-vendor-table-wrap">
                            <table className="invoice-table pm-vendor-table">
                                <thead>
                                    <tr>
                                        <th>Vendor</th>
                                        <th>Email</th>
                                        <th>Profile</th>
                                        <th>Invoice Number</th>
                                        <th>Project Assigned By</th>
                                        <th>Amount</th>
                                        <th>Status</th>
                                        <th>Submitted At</th>
                                        <th>Approved At</th>
                                        <th>Paid At</th>
                                        <th>Action</th>
                                    </tr>
                                </thead>

                                <tbody>
                                    {filteredTableRows.length === 0 ? (
    <tr>
        <td colSpan="11" style={{ textAlign: "center", padding: "25px" }}>
            No records found for the selected filters.
        </td>
    </tr>
) : (
    filteredTableRows.map(({ vendor, invoice, key }) => (
                                        <tr key={key}>
                                            <td className="pm-vendor-name">
                                                {vendor.vendorName}
                                            </td>

                                            <td className="pm-vendor-email">
                                                {vendor.vendorEmail}
                                            </td>

                                            <td>
                                                <span className={`invoice-status ${vendor.profileCompleted ? "approved" : "not_submitted"
                                                    }`}>
                                                    {vendor.profileCompleted
                                                        ? "Complete"
                                                        : "Incomplete"}
                                                </span>
                                            </td>

                                            <td className="pm-invoice-number">
                                                {invoice?.invoiceNumber || "-"}
                                            </td>

                                            <td className="pm-assigned-by">
                                                {invoice?.kindAttn || "-"}
                                            </td>

                                            <td className="pm-amount">
                                                {invoice ? formatMoney(invoice.totalAmount) : "-"}
                                            </td>

                                            <td>
                                                <span className={`invoice-status ${invoice?.status || "not_submitted"
                                                    }`}>
                                                    {invoice
                                                        ? invoice.status.replaceAll("_", " ")
                                                        : "Not Submitted"}
                                                </span>
                                            </td>

                                            <td className="pm-date-cell">
                                                {invoice
                                                    ? formatDateTime(invoice.submittedAt)
                                                    : "-"}
                                            </td>

                                            <td>
                                                {invoice
                                                    ? invoice.approvedAt
                                                        ? formatDateTime(invoice.approvedAt)
                                                        : ["approved", "forwarded_to_accounts", "paid"].includes(invoice.status)
                                                            ? "Approved (date not recorded)"
                                                            : "Pending"
                                                    : "-"}
                                            </td>

                                            <td className="pm-date-cell">
                                                {invoice
                                                    ? formatDateTime(invoice.paidAt)
                                                    : "-"}
                                            </td>

                                            <td className="pm-action-cell">
                                                {invoice ? (
                                                    <Link
                                                        to={`/pm/invoices/${invoice.id}`}
                                                        className="download-button"
                                                    >
                                                        Review Invoice
                                                    </Link>
                                                ) : (
                                                    <span className="muted">
                                                        Awaiting submission
                                                    </span>
                                                )}
                                            </td>
                                        </tr>
                                    )))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </section>

            </main>
        </div>
    );
}

export default PMDashboard;
