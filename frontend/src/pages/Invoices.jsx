
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { jsPDF } from "jspdf";
import { apiRequest } from "../services/api";
import Process9Header from "../components/Process9Header";

function formatMoney(value) {
    return new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        minimumFractionDigits: 2
    }).format(Number(value || 0));
}

function formatDateTime(value) {
    if (!value) return "Pending";

    return new Intl.DateTimeFormat("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true
    }).format(new Date(value));
}

function wordsBelowHundred(number) {
    const ones = [
        "Zero", "One", "Two", "Three", "Four",
        "Five", "Six", "Seven", "Eight", "Nine",
        "Ten", "Eleven", "Twelve", "Thirteen",
        "Fourteen", "Fifteen", "Sixteen", "Seventeen",
        "Eighteen", "Nineteen"
    ];

    const tens = [
        "", "", "Twenty", "Thirty", "Forty",
        "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"
    ];

    if (number < 20) return ones[number];

    return `${tens[Math.floor(number / 10)]}${number % 10 ? " " + ones[number % 10] : ""
        }`;
}

function wordsBelowThousand(number) {
    if (number < 100) return wordsBelowHundred(number);

    const hundred = Math.floor(number / 100);
    const remainder = number % 100;

    return `${wordsBelowHundred(hundred)} Hundred${remainder ? " " + wordsBelowHundred(remainder) : ""
        }`;
}

function numberToIndianWords(number) {
    if (!number) return "Zero";

    const parts = [];
    let remainder = number;

    const scales = [
        [10000000, "Crore"],
        [100000, "Lakh"],
        [1000, "Thousand"],
        [1, ""]
    ];

    for (const [value, label] of scales) {
        const count = Math.floor(remainder / value);

        if (count > 0) {
            parts.push(
                `${wordsBelowThousand(count)}${label ? " " + label : ""}`
            );
            remainder %= value;
        }
    }

    return parts.join(" ");
}

function amountInWords(amount) {
    const safeAmount = Math.max(0, Number(amount) || 0);
    const rupees = Math.floor(safeAmount + 0.000001);
    const paise = Math.round((safeAmount - rupees) * 100);

    let result = `Rupees ${numberToIndianWords(rupees)}`;

    if (paise > 0) {
        result += ` and Paise ${wordsBelowThousand(paise)}`;
    }

    return `${result} Only`;
}


function downloadInvoicePdf(invoice, items) {
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const pageWidth = 210;
    const left = 12;
    const right = 198;

    const vendor = invoice.vendor_snapshot || {};
    const total = Number(invoice.total_amount || 0);

    const drawTableHeader = (y) => {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(9);

        doc.rect(left, y, right - left, 12);
        doc.text("S.No.", 14, y + 8);
        doc.text("Project Name", 25, y + 8);
        doc.text("Unit Price", 116, y + 5);
        doc.text("(Rs.)", 116, y + 9);
        doc.text("Qty", 145, y + 5);
        doc.text("(Words)", 142, y + 9);
        doc.text("Price", 174, y + 5);
        doc.text("(Rs.)", 174, y + 9);

        doc.line(22, y, 22, y + 12);
        doc.line(112, y, 112, y + 12);
        doc.line(138, y, 138, y + 12);
        doc.line(166, y, 166, y + 12);

        return y + 12;
    };

    // Invoice title
    doc.setFont("helvetica", "bold");
    doc.setFontSize(17);
    doc.text("BILL", pageWidth / 2, 16, { align: "center" });

    // Bill To
    doc.setFontSize(10);
    doc.text("Bill to:", left, 28);

    doc.setFont("helvetica", "normal");
    doc.text("Process Nine Technologies Pvt. Ltd.", left, 35);

    const billAddress = doc.splitTextToSize(
        invoice.bill_to_address || "",
        88
    );
    doc.text(billAddress, left, 41);

    doc.setFont("helvetica", "bold");
    doc.text("GST No.: 06AAFCP9379M1ZL", left, 53);

    // From
    doc.setFont("helvetica", "bold");
    doc.text("From:", 108, 28);

    doc.setFont("helvetica", "normal");
    const vendorName = doc.splitTextToSize(vendor.fullName || "", 80);
    doc.text(vendorName, 108, 35);

    const vendorAddress = doc.splitTextToSize(vendor.address || "", 80);
    doc.text(vendorAddress, 108, 41);

    doc.setFont("helvetica", "bold");
    doc.text(`PAN No.: ${vendor.panNumber || ""}`, 108, 53);
    doc.text(`GST No.: ${vendor.gstNumber || ""}`, 108, 59);
    doc.text(`Bill No.: ${invoice.invoice_number || ""}`, 108, 66);

    doc.text(
        `Date: ${String(invoice.invoice_date || "").slice(0, 10)}`,
        108,
        73
    );

    // Invoice items
    let y = 82;
    y = drawTableHeader(y);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);

    items.forEach((item, index) => {
        const projectNameLines = doc.splitTextToSize(
            item.project_name || "",
            83
        );

        const rowHeight = Math.max(10, projectNameLines.length * 4 + 4);

        if (y + rowHeight > 245) {
            doc.addPage();
            y = 18;
            y = drawTableHeader(y);
        }

        doc.rect(left, y, right - left, rowHeight);

        doc.line(22, y, 22, y + rowHeight);
        doc.line(112, y, 112, y + rowHeight);
        doc.line(138, y, 138, y + rowHeight);
        doc.line(166, y, 166, y + rowHeight);

        doc.text(String(index + 1), 16, y + 6);
        doc.text(projectNameLines, 24, y + 6);
        doc.text(String(Number(item.unit_price).toFixed(4)), 114, y + 6);
        doc.text(String(item.quantity_words), 144, y + 6);
        doc.text(Number(item.line_total).toFixed(2), 168, y + 6);

        y += rowHeight;
    });

    // Terms and total
    y += 5;

    if (y + 100 > 280) {
        doc.addPage();
        y = 20;
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text("Terms:", left, y + 5);

    doc.setFont("helvetica", "normal");
    const termLines = doc.splitTextToSize(invoice.terms || "", 90);
    doc.text(termLines, left, y + 12);

    doc.setFont("helvetica", "bold");
    doc.text("Total (Rs.):", 145, y + 5);
    doc.text(formatMoney(total).replace("₹", "Rs. "), 145, y + 13);

    doc.text("Total Invoice Amount in words:", left, y + 27);

    doc.setFont("helvetica", "normal");
    const words = doc.splitTextToSize(amountInWords(total), 180);
    doc.text(words, left, y + 34);

    // Signature section - vendor signature on left
    let signatureY = y + 65;

    if (signatureY + 30 > 280) {
        doc.addPage();
        signatureY = 35;
    }

    // Add saved vendor signature image
    if (vendor.signatureData) {
        try {
            const signatureData = vendor.signatureData;
            const imageFormat = signatureData.startsWith("data:image/png")
                ? "PNG"
                : "JPEG";

            const imageProperties = doc.getImageProperties(signatureData);

            const maxWidth = 55;
            const maxHeight = 18;

            const scale = Math.min(
                maxWidth / imageProperties.width,
                maxHeight / imageProperties.height
            );

            const imageWidth = imageProperties.width * scale;
            const imageHeight = imageProperties.height * scale;

            doc.addImage(
                signatureData,
                imageFormat,
                left,
                signatureY - imageHeight - 3,
                imageWidth,
                imageHeight
            );
        } catch (error) {
            console.error("Unable to add vendor signature to PDF:", error);
        }
    }

    // Signature lines and labels
    doc.line(left, signatureY, 92, signatureY);
    doc.line(117, signatureY, right, signatureY);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text("Vendor Signature", left, signatureY + 6);
    doc.text("Authorised Signatory", 117, signatureY + 6);

    // Payment note
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.text(
        "Note: Payment by Cheque/DD/RTGS in favour of",
        left,
        signatureY + 17
    );

    doc.text(
        "................................ payable at ........................",
        left,
        signatureY + 22
    );

    // Bank details - below signature section
    const bankY = signatureY + 34;

    if (bankY + 40 > 285) {
        doc.addPage();

        doc.setFont("helvetica", "bold");
        doc.setFontSize(10);
        doc.text("Bank Details", left, 18);

        drawBankDetails(doc, vendor, 24, left);
    } else {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(10);
        doc.text("Bank Details", left, bankY);

        drawBankDetails(doc, vendor, bankY + 6, left);
    }

    const safeNumber = (invoice.invoice_number || "Invoice")
        .replace(/[^a-zA-Z0-9-_]/g, "_");

    doc.save(`${safeNumber}.pdf`);
}


function drawBankDetails(doc, vendor, y, x) {
    const bankRows = [
        ["Name", vendor.accountHolderName],
        ["Account Number", vendor.bankAccountNumber],
        ["Bank IFSC Code", vendor.ifscCode],
        ["Bank Name", vendor.bankName],
        ["Branch", vendor.bankBranch],
        ["City", vendor.bankCity],
        ["Account type", vendor.accountType]
    ];

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);

    bankRows.forEach(([label, value], index) => {
        doc.setFont("helvetica", "bold");
        doc.text(`${label}:`, x, y + index * 5);

        doc.setFont("helvetica", "normal");
        doc.text(String(value || ""), x + 43, y + index * 5);
    });
}


function Invoices() {
    const [invoices, setInvoices] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [selectedMonth, setSelectedMonth] = useState("all");
    const [selectedStatus, setSelectedStatus] = useState("all");

    const location = useLocation();

    const loadInvoices = async () => {
        try {
            const data = await apiRequest("/vendor/invoices");
            setInvoices(data.invoices || []);
            setError("");
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadInvoices();
    }, []);

    // Available months - use original invoices here
    const availableMonths = [
        ...new Set(
            invoices.map(invoice =>
                String(invoice.invoiceMonth).slice(0, 7)
            )
        )
    ].sort((a, b) => b.localeCompare(a));

    // Apply month and status filters
    const filteredInvoices = invoices.filter(invoice => {
        const invoiceMonth = String(invoice.invoiceMonth).slice(0, 7);

        const matchesMonth =
            selectedMonth === "all" || invoiceMonth === selectedMonth;

        const matchesStatus =
            selectedStatus === "all" || invoice.status === selectedStatus;

        return matchesMonth && matchesStatus;
    });

    function formatMonth(month) {
        return new Date(`${month}-01T00:00:00`).toLocaleDateString("en-IN", {
            month: "long",
            year: "numeric"
        });
    }

    const handleDownload = async (invoiceId) => {
        try {
            const data = await apiRequest(`/vendor/invoices/${invoiceId}`);
            downloadInvoicePdf(data.invoice, data.items || []);
        } catch (err) {
            setError(err.message);
        }
    };

    return (
        <>
        <Process9Header />
        <div className="invoice-page">
            <div className="invoice-container">

                <header className="invoice-page-header">
                    <div>
                        <span className="eyebrow">VENDOR WORKSPACE</span>
                        <h1>My Invoices</h1>
                        <p className="muted">
                            View and download your submitted invoices.
                        </p>
                    </div>

                    <div className="invoice-header-actions">
                        <Link to="/vendor/dashboard" className="secondary-button">
                            Dashboard
                        </Link>

                        <Link to="/vendor/invoices/new" className="primary-button">
                            + Create Invoice
                        </Link>
                    </div>
                </header>

                {location.state?.message && (
                    <div className="success-message invoice-alert">
                        {location.state.message}
                    </div>
                )}

                {error && <div className="error-message">{error}</div>}

                <section className="invoice-form-card">
                    <div className="invoice-section-heading">
                        <h2>Invoice History</h2>
                        <button
                            className="secondary-button"
                            onClick={loadInvoices}
                            type="button"
                        >
                            Refresh
                        </button>
                    </div>

                    <div className="invoice-filters">
                        <div>
                            <label>Invoice Month</label>
                            <select
                                value={selectedMonth}
                                onChange={e => setSelectedMonth(e.target.value)}
                            >
                                <option value="all">All Months</option>
                                {availableMonths.map(month => (
                                    <option key={month} value={month}>
                                        {formatMonth(month)}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label>Invoice Status</label>
                            <select
                                value={selectedStatus}
                                onChange={e => setSelectedStatus(e.target.value)}
                            >
                                <option value="all">All Statuses</option>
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
                                setSelectedMonth("all");
                                setSelectedStatus("all");
                            }}
                        >
                            Reset Filters
                        </button>
                    </div>

                    <p className="muted">
                        Showing {filteredInvoices.length} of {invoices.length} invoices
                    </p>

                    {loading ? (
                        <p className="muted">Loading invoices...</p>
                    ) : invoices.length === 0 ? (
                        <div className="invoice-empty-state">
                            <h3>No invoices submitted yet</h3>
                            <p className="muted">
                                Create your first invoice to see it listed here.
                            </p>
                            <Link to="/vendor/invoices/new" className="primary-button">
                                Create New Invoice
                            </Link>
                        </div>
                    ) : (
                        <div className="invoice-table-wrap">
                            <table className="invoice-table">
                                <thead>
                                    <tr>
                                        <th>Invoice No.</th>
                                        <th>Invoice Month</th>
                                        <th>Submission Date</th>
                                        <th>Approved At</th>
                                        <th>Paid At</th>
                                        <th>Total Amount</th>
                                        <th>Status</th>
                                        <th>Action</th>
                                    </tr>
                                </thead>

                                <tbody>
                                    {filteredInvoices.length === 0 ? (
                                        <tr>
                                            <td colSpan="8" style={{ textAlign: "center", padding: "25px" }}>
                                                No invoices found for the selected filters.
                                            </td>
                                        </tr>
                                    ) : (
                                        filteredInvoices.map(invoice => (
                                            <tr key={invoice.id}>
                                                <td>{invoice.invoiceNumber}</td>
                                                <td>{String(invoice.invoiceMonth).slice(0, 7)}</td>
                                                <td>{formatDateTime(invoice.submittedAt)}</td>

                                                <td>
                                                    {invoice.approvedAt
                                                        ? formatDateTime(invoice.approvedAt)
                                                        : ["approved", "forwarded_to_accounts", "paid"].includes(invoice.status)
                                                            ? "Approved (date not recorded)"
                                                            : "Pending"}
                                                </td>

                                                <td>{formatDateTime(invoice.paidAt)}</td>
                                                <td>{formatMoney(invoice.totalAmount)}</td>

                                                <td>
                                                    <span className={`invoice-status ${invoice.status}`}>
                                                        {String(invoice.status).replaceAll("_", " ")}
                                                    </span>
                                                </td>

                                                <td>
                                                    <div className="invoice-row-actions">
                                                        {invoice.status === "correction_required" ? (
                                                            <Link
                                                                to={`/vendor/invoices/${invoice.id}/correction`}
                                                                className="correction-button"
                                                            >
                                                                View & Correct
                                                            </Link>
                                                        ) : (
                                                            <button
                                                                className="download-button"
                                                                onClick={() => handleDownload(invoice.id)}
                                                                type="button"
                                                            >
                                                                Download PDF
                                                            </button>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    )}
                </section>
            </div>
        </div>
        </>
    );
}

export default Invoices;

