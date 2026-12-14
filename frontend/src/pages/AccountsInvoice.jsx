
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { apiRequest } from "../services/api";
import Process9Header from "../components/Process9Header";

const money = (value) =>
  Number(value || 0).toLocaleString("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2
  });

const box = {
  background: "#fff",
  border: "1px solid #e2e8f0",
  borderRadius: "12px",
  padding: "20px",
  marginBottom: "20px"
};

const field = {
  width: "100%",
  padding: "11px",
  border: "1px solid #cbd5e1",
  borderRadius: "8px",
  boxSizing: "border-box",
  marginTop: "6px"
};


const printStyles = `
  @media print {
    @page {
      size: A4;
      margin: 12mm;
    }

    html, body, #root {
      height: auto !important;
      min-height: 0 !important;
      overflow: visible !important;
    }

    body {
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    #root, #root * {
      overflow: visible !important;
      max-height: none !important;
    }

    button,
    a {
      display: none !important;
    }

    table {
      width: 100% !important;
      min-width: 0 !important;
      border-collapse: collapse !important;
    }

    th, td {
      font-size: 9px !important;
      padding: 7px !important;
      overflow-wrap: anywhere;
    }

    tr {
      break-inside: avoid;
      page-break-inside: avoid;
    }

    h1, h2, h3 {
      break-after: avoid;
      page-break-after: avoid;
    }

    img {
      max-width: 100% !important;
    }

    form input,
    form select,
    form textarea {
      border: 1px solid #ddd !important;
    }
  }
`;


export default function AccountsInvoice() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [invoice, setInvoice] = useState(null);
  const [items, setItems] = useState([]);
  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [paymentDate, setPaymentDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [paymentReference, setPaymentReference] = useState("");
  const [paymentMode, setPaymentMode] = useState("NEFT");
  const [tdsAmount, setTdsAmount] = useState("0");
  const [accountsNote, setAccountsNote] = useState("");

  useEffect(() => {
    async function loadInvoice() {
      try {
        setLoading(true);
        const data = await apiRequest(`/accounts/invoices/${id}`);

        setInvoice(data.invoice);
        setItems(data.items || []);
        setComments(data.comments || []);

        if (data.invoice?.payment_date) {
          setPaymentDate(
            String(data.invoice.payment_date).slice(0, 10)
          );
        }

        if (data.invoice?.payment_reference) {
          setPaymentReference(data.invoice.payment_reference);
        }

        if (data.invoice?.payment_mode) {
          setPaymentMode(data.invoice.payment_mode);
        }

        const savedTds = Number(data.invoice?.tds_amount || 0);

if (data.invoice?.status === "paid") {
  setTdsAmount(String(savedTds));
} else if (savedTds > 0) {
  setTdsAmount(savedTds.toFixed(2));
} else {
  const defaultTds = Number(data.invoice?.total_amount || 0) * 0.02;
  setTdsAmount(defaultTds.toFixed(2));
} 



        if (data.invoice?.accounts_note) {
          setAccountsNote(data.invoice.accounts_note);
        }
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }

    loadInvoice();
  }, [id]);

  const total = Number(invoice?.total_amount || 0);
  const tds = Number(tdsAmount || 0);
  const netPayable = total - tds;

  async function handlePayment(e) {
    e.preventDefault();

    if (invoice?.status !== "forwarded_to_accounts") {
      setError("This invoice cannot be marked as paid.");
      return;
    }

    if (!Number.isFinite(tds) || tds < 0 || tds > total) {
      setError("Please enter a valid TDS amount.");
      return;
    }

    try {
      setSaving(true);
      setError("");
      setNotice("");

      await apiRequest(`/accounts/invoices/${id}/payment`, {
        method: "PUT",
        body: JSON.stringify({
          paymentDate,
          paymentReference,
          paymentMode,
          tdsAmount: tds,
          accountsNote
        })
      });

      setNotice("Payment successfully recorded.");
      const refreshed = await apiRequest(`/accounts/invoices/${id}`);

      setInvoice(refreshed.invoice);
      setItems(refreshed.items || []);
      setComments(refreshed.comments || []);

    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div style={{ padding: "30px" }}>Loading invoice...</div>;

  if (!invoice) {
    return (
      <div style={{ padding: "30px" }}>
        <p style={{ color: "#dc2626" }}>{error || "Invoice not found."}</p>
        <Link to="/accounts/dashboard">Back to Dashboard</Link>
      </div>
    );
  }

  const isPaid = invoice.status === "paid";

  return (
    <>
      <style>{printStyles}</style>
      <Process9Header />
    <div style={{ maxWidth: "1100px", margin: "0 auto", padding: "30px 20px" }}>
      <Link to="/accounts/dashboard" style={{ textDecoration: "none" }}>
        ← Back to Accounts Dashboard
      </Link>

      <div style={{ display: "flex", justifyContent: "space-between", gap: "16px", flexWrap: "wrap", margin: "20px 0" }}>
        <div>
          <h1 style={{ marginBottom: "6px" }}>
            {invoice.invoice_number}
          </h1>
          <span style={{ color: isPaid ? "#15803d" : "#b45309", fontWeight: 700 }}>
            {isPaid ? "PAID" : "PENDING PAYMENT"}
          </span>
        </div>
        <button
          onClick={() => window.print()}
          style={{ padding: "10px 16px", cursor: "pointer" }}
        >
          Print Details
        </button>
      </div>

      {error && <p style={{ color: "#dc2626" }}>{error}</p>}
      {notice && <p style={{ color: "#15803d" }}>{notice}</p>}

      <div style={box}>
        <h2>Vendor Information</h2>
        <p><strong>Name:</strong> {invoice.vendor_name}</p>
        <p><strong>Email:</strong> {invoice.vendor_email}</p>
        <p><strong>Address:</strong> {invoice.vendor_address || "-"}</p>
        <p><strong>PAN:</strong> {invoice.pan_number || "-"}</p>
        <p>
  <strong>Vendor GSTIN:</strong>{" "}
  {invoice.vendor_gst_number || "-"}
</p>
      </div>

      <div style={box}>
        <h2>Bank Details</h2>
        <p><strong>Account Holder:</strong> {invoice.account_holder_name || "-"}</p>
        <p><strong>Bank:</strong> {invoice.bank_name || "-"}</p>
        <p><strong>Account Number:</strong> {invoice.bank_account_number || "-"}</p>
        <p><strong>IFSC:</strong> {invoice.ifsc_code || "-"}</p>
        <p><strong>Branch:</strong> {invoice.bank_branch || "-"}</p>
        <p><strong>City:</strong> {invoice.bank_city || "-"}</p>
        <p><strong>Account Type:</strong> {invoice.account_type || "-"}</p>
      </div>

      <div style={box}>
        <h2>Invoice Information</h2>
        <p><strong>Invoice Date:</strong> {invoice.invoice_date ? new Date(invoice.invoice_date).toLocaleDateString("en-IN") : "-"}</p>
        <p><strong>Invoice Month:</strong> {invoice.invoice_month ? new Date(invoice.invoice_month).toLocaleDateString("en-IN", { month: "long", year: "numeric" }) : "-"}</p>
        <p><strong>Project Assigned By / Kind Attn:</strong> {invoice.kind_attn || "-"}</p>
        <p><strong>Bill To:</strong> {invoice.bill_to_name || "-"}</p>
        <p><strong>Bill To Address:</strong> {invoice.bill_to_address || "-"}</p>
        <p>
  <strong>Company GSTIN:</strong> 06AAFCP9379M1ZL
</p>
        <p><strong>Terms:</strong> {invoice.terms || "-"}</p>
      </div>

      <div style={box}>
        <h2>Invoice Items</h2>
        <div style={{ overflowX: "auto" }}>
       
<table style={{ width: "100%", borderCollapse: "collapse", minWidth: "850px" }}>
  <thead>
    <tr style={{ background: "#f1f5f9", textAlign: "left" }}>
      {[
        "Project",
        "Task",
        "Source Language",
        "Target Language",
        "Unit Price",
        "Qty (Words)",
        "Amount"
      ].map((heading) => (
        <th
          key={heading}
          style={{ padding: "12px", borderBottom: "1px solid #e2e8f0" }}
        >
          {heading}
        </th>
      ))}
    </tr>
  </thead>

  <tbody>
    {items.map((item) => (
      <tr key={item.id}>
        <td style={{ padding: "12px", borderBottom: "1px solid #e2e8f0" }}>
          {item.project_name}
        </td>
        <td style={{ padding: "12px", borderBottom: "1px solid #e2e8f0" }}>
          {item.task_name}
        </td>
        <td style={{ padding: "12px", borderBottom: "1px solid #e2e8f0" }}>
          {item.source_language || "-"}
        </td>
        <td style={{ padding: "12px", borderBottom: "1px solid #e2e8f0" }}>
          {item.target_language || "-"}
        </td>
        <td style={{ padding: "12px", borderBottom: "1px solid #e2e8f0" }}>
          {money(item.unit_price)}
        </td>
        <td style={{ padding: "12px", borderBottom: "1px solid #e2e8f0" }}>
          {item.quantity_words}
        </td>
        <td style={{ padding: "12px", borderBottom: "1px solid #e2e8f0" }}>
          {money(item.line_total)}
        </td>
      </tr>
    ))}
  </tbody>
</table>

        </div>

        <h3 style={{ textAlign: "right", marginTop: "20px" }}>
          Total Invoice Amount: {money(total)}
        </h3>
        {invoice.total_amount_words && (
          <p><strong>Amount in Words:</strong> {invoice.total_amount_words}</p>
        )}
      </div>

      {comments.length > 0 && (
        <div style={box}>
          <h2>Invoice Comments</h2>
          {comments.map((comment) => (
            <div key={comment.id} style={{ padding: "12px 0", borderBottom: "1px solid #e2e8f0" }}>
              <strong>{comment.author_name || "User"} ({comment.author_role || "staff"})</strong>
              <p>{comment.message}</p>
              <small style={{ color: "#64748b" }}>
                {new Date(comment.created_at).toLocaleString("en-IN")}
              </small>
            </div>
          ))}
        </div>
      )}

<div style={box}>
  <h2>Vendor Signature</h2>

  {invoice.vendor_signature ? (
    <div>
      <img
        src={invoice.vendor_signature}
        alt="Vendor uploaded signature"
        style={{
          maxWidth: "280px",
          maxHeight: "120px",
          objectFit: "contain",
          padding: "12px",
          background: "#fff",
          border: "1px solid #e2e8f0",
          borderRadius: "8px"
        }}
      />

      {invoice.vendor_signature_file_name && (
        <p style={{ color: "#64748b", fontSize: "13px" }}>
          {invoice.vendor_signature_file_name}
        </p>
      )}
    </div>
  ) : (
    <p style={{ color: "#64748b" }}>
      Vendor signature not available.
    </p>
  )}
</div>


      <div style={box}>
        <h2>{isPaid ? "Payment Information" : "Record Payment"}</h2>

        <div style={{ background: "#f8fafc", padding: "15px", borderRadius: "8px", marginBottom: "20px" }}>
          <p><strong>Invoice Amount:</strong> {money(total)}</p>
          <p><strong>TDS:</strong> {money(isPaid ? invoice.tds_amount : tds)}</p>
          <h3 style={{ marginBottom: 0 }}>
            Net Payable: {money(isPaid ? invoice.net_paid_amount : netPayable)}
          </h3>
        </div>

        <form onSubmit={handlePayment}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: "18px" }}>
            <label>
              Payment Date
              <input
                type="date"
                required
                value={paymentDate}
                disabled={isPaid}
                onChange={(e) => setPaymentDate(e.target.value)}
                style={field}
              />
            </label>

            <label>
              Payment Mode
              <select
                value={paymentMode}
                disabled={isPaid}
                onChange={(e) => setPaymentMode(e.target.value)}
                style={field}
              >
                <option value="NEFT">NEFT</option>
                <option value="RTGS">RTGS</option>
                <option value="IMPS">IMPS</option>
                <option value="UPI">UPI</option>
                <option value="Cheque">Cheque</option>
                <option value="Other">Other</option>
              </select>
            </label>

            <label>
              Transaction / UTR Reference
              <input
                value={paymentReference}
                disabled={isPaid}
                onChange={(e) => setPaymentReference(e.target.value)}
                placeholder="Enter transaction reference"
                style={field}
              />
            </label>

            <label>
              TDS Amount (₹)
              <input
                type="number"
                min="0"
                max={total}
                step="0.01"
                value={tdsAmount}
                disabled={isPaid}
                onChange={(e) => setTdsAmount(e.target.value)}
                style={field}
              />
            </label>
          </div>

          <label style={{ display: "block", marginTop: "18px" }}>
            Accounts Note
            <textarea
              rows="3"
              value={accountsNote}
              disabled={isPaid}
              onChange={(e) => setAccountsNote(e.target.value)}
              placeholder="Optional payment note"
              style={field}
            />
          </label>

          {!isPaid ? (
            <button
              type="submit"
              disabled={saving}
              style={{
                marginTop: "20px",
                padding: "12px 20px",
                background: "#15803d",
                color: "#fff",
                border: 0,
                borderRadius: "8px",
                cursor: "pointer"
              }}
            >
              {saving ? "Saving Payment..." : "Confirm Payment & Mark as Paid"}
            </button>
          ) : (
            <p style={{ color: "#15803d", fontWeight: 700, marginTop: "20px" }}>
              Payment recorded successfully.
            </p>
          )}
        </form>
      </div>
    </div>
    </>
  );
}

