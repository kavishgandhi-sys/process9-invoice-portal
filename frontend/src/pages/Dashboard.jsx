
import { useAuth } from "../context/AuthContext";
import { Link, useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import { apiRequest } from "../services/api";

function Dashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const dashboardInfo = {
    vendor: {
      title: "Vendor Dashboard",
      description: "Submit and track your monthly invoices.",
      cards: ["Invoices Submitted", "Pending Review", "Payments Received"],
    },
    pm: {
      title: "Project Manager Dashboard",
      description: "Review vendor invoices and manage approvals.",
      cards: ["Invoices Received", "Pending Approval", "Approved Invoices"],
    },
    accounts: {
      title: "Accounts Dashboard",
      description: "Manage approved invoices and vendor payments.",
      cards: ["Invoices Received", "Payments Pending", "Payments Completed"],
    },
  };

  useEffect(() => {
    async function fetchDashboardData() {
      if (!user || user.role !== "vendor") {
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        setError("");

        const data = await apiRequest("/vendor/invoices", {
          method: "GET",
        });

        const invoiceList = Array.isArray(data)
          ? data
          : data.invoices || [];

        setInvoices(invoiceList);
      } catch (err) {
        setError(err.message || "Unable to load dashboard data.");
      } finally {
        setLoading(false);
      }
    }

    fetchDashboardData();
  }, [user]);

  if (!user || !dashboardInfo[user.role]) {
    return null;
  }

  const info = dashboardInfo[user.role];

  const submittedCount = invoices.filter(
    (invoice) => invoice.status !== "draft"
  ).length;

  const pendingReviewCount = invoices.filter(
    (invoice) =>
      ["submitted", "under_review", "resubmitted"].includes(invoice.status)
  ).length;

  const paidCount = invoices.filter(
    (invoice) => invoice.status === "paid"
  ).length;

  const stats = [
    {
      label: "Invoices Submitted",
      count: submittedCount,
    },
    {
      label: "Pending Review",
      count: pendingReviewCount,
    },
    {
      label: "Payments Received",
      count: paidCount,
    },
  ];

 const recentInvoices = [...invoices]
  .sort(
    (a, b) =>
      new Date(b.createdAt || 0) -
      new Date(a.createdAt || 0)
  )
  .slice(0, 5);

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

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
        <div className="sidebar-link active">Dashboard</div>
      </aside>

      <main className="dashboard-main">
        <header className="dashboard-header">
          <div>
            <h2>{info.title}</h2>
            <p className="muted">Billing Management System</p>
          </div>

          <div className="header-actions">
            {user.role === "vendor" && (
              <>
                <Link to="/vendor/invoices" className="secondary-button">
                  My Invoices
                </Link>

                <Link to="/vendor/profile" className="secondary-button">
                  My Profile
                </Link>
              </>
            )}

            <button className="secondary-button" onClick={handleLogout}>
              Logout
            </button>
          </div>
        </header>

        <section className="welcome-card">
          <span className="eyebrow">OVERVIEW</span>
          <h1>Welcome, {user.fullName}</h1>
          <p>{info.description}</p>
        </section>

        <section className="dashboard-cards">
          {user.role === "vendor" ? (
            stats.map((stat) => (
              <div className="stat-card" key={stat.label}>
                <p>{stat.label}</p>

                <h2>
                  {loading ? "..." : stat.count}
                </h2>

                <span className="muted">
                  {loading
                    ? "Loading records..."
                    : stat.count === 0
                    ? "No records available yet"
                    : "Based on your invoices"}
                </span>
              </div>
            ))
          ) : (
            info.cards.map((card) => (
              <div className="stat-card" key={card}>
                <p>{card}</p>
                <h2>0</h2>
                <span className="muted">No records available yet</span>
              </div>
            ))
          )}
        </section>

        {error && (
          <p style={{ color: "#dc2626", marginTop: "20px" }}>
            {error}
          </p>
        )}

        <section className="empty-section">
          <h3>Recent Activity</h3>

          {loading ? (
            <p className="muted">Loading recent invoices...</p>
          ) : recentInvoices.length > 0 ? (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr>
                    <th style={{ textAlign: "left", padding: "12px" }}>
                      Invoice Number
                    </th>
                    <th style={{ textAlign: "left", padding: "12px" }}>
                      Amount
                    </th>
                    <th style={{ textAlign: "left", padding: "12px" }}>
                      Status
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {recentInvoices.map((invoice) => (
                    <tr key={invoice.id}>
                      <td style={{ padding: "12px" }}>
                        {invoice.invoiceNumber}
                      </td>
                      <td style={{ padding: "12px" }}>
                        ₹{Number(invoice.totalAmount || 0).toLocaleString("en-IN")}
                      </td>
                      <td style={{ padding: "12px" }}>
                        {invoice.status?.replaceAll("_", " ")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted">
              Your billing activity will appear here.
            </p>
          )}
        </section>
      </main>
    </div>
  );
}

export default Dashboard;
