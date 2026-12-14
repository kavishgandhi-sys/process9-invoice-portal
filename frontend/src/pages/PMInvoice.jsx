
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { apiRequest } from "../services/api";
import Process9Header from "../components/Process9Header";
function PMInvoice() {
    const { id } = useParams();
    const [selectedScreenshot, setSelectedScreenshot] = useState(null);
    const [data, setData] = useState(null);
    const [commentText, setCommentText] = useState("");
    const [notice, setNotice] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [screenshots, setScreenshots] = useState([]);
    const [selectedCorrectionItemIds, setSelectedCorrectionItemIds] = useState([]);

    const loadInvoice = async () => {
        try {
            setError("");
            const result = await apiRequest(`/pm/invoices/${id}`);
            setData(result);
        } catch (err) {
            setError(err.message);
            setData(null);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadInvoice();
    }, [id]);

    const performAction = async (endpoint, body = {}) => {
        setSaving(true);
        setError("");
        setNotice("");

        try {
            const result = await apiRequest(endpoint, {
                method: "POST",
                body: JSON.stringify(body)
            });

            setNotice(result.message || "Action completed successfully.");
            setCommentText("");
            await loadInvoice();

        } catch (err) {
            setError(err.message);
        } finally {
            setSaving(false);
        }
    };

    const addScreenshots = (files) => {
        const selectedFiles = Array.from(files || []);

        const validFiles = selectedFiles.filter(file =>
            file.type.startsWith("image/")
        );

        if (validFiles.length !== selectedFiles.length) {
            setError("Only image files are allowed.");
        }

        setScreenshots(current => {
            const remaining = 10 - current.length;

            if (remaining <= 0) {
                setError("Maximum 10 screenshots are allowed.");
                return current;
            }

            if (validFiles.length > remaining) {
                setError("Maximum 10 screenshots are allowed.");
            }

            const accepted = validFiles.slice(0, remaining);

            const oversized = accepted.filter(
                file => file.size > 5 * 1024 * 1024
            );

            if (oversized.length > 0) {
                setError("Each screenshot must be 5 MB or smaller.");
            }

            const finalFiles = accepted.filter(
                file => file.size <= 5 * 1024 * 1024
            );

            return [
                ...current,
                ...finalFiles.map(file => ({
                    file,
                    preview: URL.createObjectURL(file),
                    id: `${Date.now()}-${Math.random()}`
                }))
            ];
        });
    };

    const removeScreenshot = (screenshotId) => {
        setScreenshots(current => {
            const selected = current.find(
                item => item.id === screenshotId
            );

            if (selected) {
                URL.revokeObjectURL(selected.preview);
            }

            return current.filter(
                item => item.id !== screenshotId
            );
        });
    };

    const handleScreenshotPaste = (event) => {
        const pastedImages = Array.from(
            event.clipboardData.items
        )
            .filter(item => item.type.startsWith("image/"))
            .map(item => item.getAsFile())
            .filter(Boolean);

        if (pastedImages.length > 0) {
            event.preventDefault();
            addScreenshots(pastedImages);
        }
    };

    const requestCorrection = async () => {
    if (!commentText.trim()) {
        setError("Please enter a correction message.");
        return;
    }

    if (selectedCorrectionItemIds.length === 0) {
        setError("Please select at least one item for correction.");
        return;
    }

    setSaving(true);
    setError("");
    setNotice("");

    try {
        const formData = new FormData();

        formData.append("message", commentText.trim());
        formData.append(
            "itemIds",
            JSON.stringify(selectedCorrectionItemIds)
        );

        screenshots.forEach(item => {
            formData.append("screenshots", item.file);
        });

        const result = await apiRequest(
            `/pm/invoices/${id}/comments`,
            {
                method: "POST",
                body: formData
            }
        );

        screenshots.forEach(item => {
            URL.revokeObjectURL(item.preview);
        });

        setScreenshots([]);
        setCommentText("");
        setSelectedCorrectionItemIds([]);
        setNotice(result.message || "Correction request sent successfully.");

        await loadInvoice();

    } catch (err) {
        setError(err.message);
    } finally {
        setSaving(false);
    }
};

    if (loading) {
        return (
                <>
                    <Process9Header />
                    <div className="invoice-page">Loading invoice...</div>
                </>
            );
        }
    

    if (!data) {
        return (
            <>
                <Process9Header />
                <div className="invoice-page">
                    <div className="error-message">
                        {error || "Invoice not found."}
                    </div>
                    <Link to="/pm/dashboard">Back to Dashboard</Link>
                </div>
            </>
        );
    }

    const { invoice, items = [], comments = [] } = data;
    const vendor = invoice.vendor_details || {};
    const total = Number(invoice.total_amount || 0);

    const canReview = [
        "submitted",
        "under_review",
        "resubmitted"
    ].includes(invoice.status);

    return (
        <>
            <Process9Header />

            <div className="invoice-page">
                <div className="invoice-container">

                    <header className="invoice-page-header">
                        <div>
                            <span className="eyebrow">PM WORKSPACE</span>
                            <h1>Invoice Review</h1>
                            <p className="muted">
                                {invoice.invoice_number}
                            </p>
                        </div>

                        <Link
                            to="/pm/dashboard"
                            className="secondary-button"
                        >
                            Back to Dashboard
                        </Link>
                    </header>

                    {notice && (
                        <div className="success-message">{notice}</div>
                    )}

                    {error && (
                        <div className="error-message">{error}</div>
                    )}

                    {/* INVOICE INFORMATION */}

                    <section className="invoice-form-card">
                        <div className="invoice-section-heading">
                            <h2>Invoice Information</h2>

                            <span className={`invoice-status ${invoice.status}`}>
                                {invoice.status.replaceAll("_", " ")}
                            </span>
                        </div>

                        <div className="invoice-form-grid">
                            <p>
                                <strong>Invoice Number:</strong>{" "}
                                {invoice.invoice_number}
                            </p>

                            <p>
                                <strong>Billing Month:</strong>{" "}
                                {String(invoice.invoice_month).slice(0, 7)}
                            </p>

                            <p>
                                <strong>Vendor:</strong> {invoice.vendor_name}
                            </p>

                            <p>
                                <strong>Email:</strong> {invoice.vendor_email}
                            </p>
                            <p>
                                <strong>Total:</strong> ₹{total.toFixed(2)}
                            </p>

                            <p>
                                <strong>PAN:</strong> {vendor.panNumber}
                            </p>

                            <p>
                                <strong>Address:</strong> {vendor.address}
                            </p>


                            <p>
                                <strong>Company GSTIN:</strong> 06AAFCP9379M1ZL
                            </p>

                            <p>
                                <strong>Vendor GSTIN:</strong>{" "}
                                {vendor.gstNumber || "Not Provided"}
                            </p>

                            <p>
                                <strong>Submitted At:</strong>{" "}
                                {formatDateTime(invoice.submitted_at)}
                            </p>

                            <p>
                                <strong>Approved At:</strong>{" "}
                                {invoice.approved_at
                                    ? formatDateTime(invoice.approved_at)
                                    : ["approved", "forwarded_to_accounts", "paid"].includes(invoice.status)
                                        ? "Approved (date not recorded)"
                                        : "Pending"}
                            </p>


                            <p>
                                <strong>Paid At:</strong>{" "}
                                {formatDateTime(invoice.paid_at)}
                            </p>
                        </div>
                    </section>

                    {/* LINE ITEMS */}
                    <section className="invoice-form-card">
                        <h2>Invoice Line Items</h2>

                        <div className="invoice-table-wrap">

                            <table className="invoice-table">
                                
                                <thead>
                                    <tr>
                                        <th>S.No.</th>
                                        <th>Project</th>
                                        <th>Task</th>
                                        <th>Assigned By</th>
                                        <th>Unit Price</th>
                                        <th>Qty (Words)</th>
                                        <th>Price</th>
                                        <th>Correction</th>
                                        <th>Action</th>
                                    </tr>
                                </thead>

                                <tbody>
    {items.map((item, index) => (
        <tr key={item.id}>
            <td>{index + 1}</td>
            <td>{item.project_name}</td>
            <td>{item.task_name}</td>
            <td>{item.assigned_by || "—"}</td>
            <td>₹{Number(item.unit_price).toFixed(4)}</td>
            <td>{item.quantity_words}</td>
            <td>₹{Number(item.line_total).toFixed(2)}</td>

            {/* CORRECTION CHECKBOX */}
            <td>
                {!item.approved_at && canReview ? (
                    <input
                        type="checkbox"
                        checked={selectedCorrectionItemIds.includes(String(item.id))}
                        disabled={saving}
                        onChange={e => {
                            const itemId = String(item.id);

                            setSelectedCorrectionItemIds(current =>
                                e.target.checked
                                    ? [...new Set([...current, itemId])]
                                    : current.filter(id => id !== itemId)
                            );
                        }}
                    />
                ) : item.approved_at ? (
                    <span className="muted">Not eligible</span>
                ) : (
                    "—"
                )}
            </td>

            {/* APPROVAL ACTION */}
            <td>
                {item.approved_at ? (
                    <span className="success-message">Approved</span>
                ) : canReview ? (
                    <button
                        className="primary-button"
                        type="button"
                        disabled={saving}
                        onClick={() =>
                            performAction(
                                `/pm/invoices/${id}/items/${item.id}/approve`
                            )
                        }
                    >
                        {saving ? "Please wait..." : "Approve"}
                    </button>
                ) : (
                    <span className="muted">Pending</span>
                )}
            </td>
        </tr>
    ))}
</tbody>
                            </table>

                        </div>

                        <div className="invoice-total">
                            <span>Total Invoice Amount</span>
                            <strong>₹{total.toFixed(2)}</strong>
                        </div>

                        <p className="muted">
                            Terms: {invoice.terms || "Not specified"}
                        </p>
                    </section>

                    {/* REVIEW COMMENTS */}
                    <section className="invoice-form-card">
                        <h2>Review Comments</h2>

                        {comments.length === 0 ? (
                            <p className="muted">No comments yet.</p>
                        ) : (
                            <div className="comment-list">
                                {comments.map(comment => (
                                    <div
                                        className="comment-card"
                                        key={comment.id}
                                    >
                                        <div className="comment-heading">
                                            <strong>
                                                {comment.author_name}
                                            </strong>

                                            <span className="invoice-status">
                                                {comment.author_role}
                                            </span>
                                        </div>

                                        <p>{comment.message}</p>

                                        {/* COMMENT SCREENSHOTS */}
                                        {comment.attachments?.length > 0 && (
                                            <div className="comment-attachments">
                                                <strong>
                                                    Attached Screenshots
                                                </strong>

                                                <div className="screenshot-grid">

                                                    {comment.attachments?.length > 0 && (
                                                        <div className="comment-attachments">
                                                            <strong>Attached Screenshots</strong>

                                                            <div className="screenshot-grid">
                                                                {comment.attachments.map((attachment, index) => (
                                                                    <div
                                                                        className="screenshot-preview"
                                                                        key={attachment.id || index}
                                                                    >
                                                                        <button
                                                                            type="button"
                                                                            className="screenshot-image-button"
                                                                            onClick={() => setSelectedScreenshot(
                                                                                `data:${attachment.mime_type};base64,${attachment.file_data}`
                                                                            )}
                                                                        >
                                                                            <img
                                                                                src={`data:${attachment.mime_type};base64,${attachment.file_data}`}
                                                                                alt={attachment.file_name || "Correction screenshot"}
                                                                            />
                                                                        </button>

                                                                        <small>{attachment.file_name}</small>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    )}

                                                </div>
                                            </div>
                                        )}

                                        <small className="muted">
                                            {formatDateTime(comment.created_at)}
                                        </small>
                                    </div>
                                ))}
                            </div>
                        )}
                    </section>

                    {/* PM ACTIONS */}
                    {canReview && (
                        <section className="invoice-form-card">
                            <h2>PM Actions</h2>

                            <div className="field">
                                <label>Correction Message for Vendor</label>

                                <textarea
                                    rows="4"
                                    value={commentText}
                                    onChange={e => setCommentText(e.target.value)}
                                    onPaste={handleScreenshotPaste}
                                    placeholder="Mention corrections here. You can also paste screenshots using Ctrl + V..."
                                />
                            </div>

                            <div className="field">
                                <label>
                                    Attach Screenshots ({screenshots.length}/10)
                                </label>

                                <input
                                    type="file"
                                    accept="image/*"
                                    multiple
                                    onChange={e => {
                                        addScreenshots(e.target.files);
                                        e.target.value = "";
                                    }}
                                />

                                <p className="muted">
                                    Paste screenshots in the message box using
                                    Ctrl + V, or select multiple images.
                                    Maximum 10 images, 5 MB each.
                                </p>
                            </div>

                            {/* SCREENSHOT PREVIEW */}
                            {screenshots.length > 0 && (
                                <div className="screenshot-grid">
                                    {screenshots.map(item => (
                                        <div
                                            className="screenshot-preview"
                                            key={item.id}
                                        >
                                            <img
                                                src={item.preview}
                                                alt="Correction screenshot"
                                            />

                                            <button
                                                type="button"
                                                className="remove-item-button"
                                                onClick={() =>
                                                    removeScreenshot(item.id)
                                                }
                                            >
                                                Remove
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}

                            <div className="pm-actions">

                                {/* REQUEST CORRECTIONS */}
                                
<p className="muted">
    Selected items: {selectedCorrectionItemIds.length}
</p>
                                <button
                                    className="warning-button"
                                    type="button"
                                    disabled={saving || !commentText.trim()|| selectedCorrectionItemIds.length === 0}
                                    onClick={requestCorrection}
                                >
                                    {saving
                                        ? "Please wait..."
                                        : "Request Corrections"}
                                </button>

                                {/* APPROVE INVOICE
                            <button
                                className="primary-button"
                                type="button"
                                disabled={saving}
                                onClick={() =>
                                    performAction(
                                        `/pm/invoices/${id}/approve`
                                    )
                                }
                            >
                                {saving
                                    ? "Please wait..."
                                    : "Approve Invoice"}
                            </button> */}

                            </div>
                        </section>

                    )}


                    <section className="invoice-form-card">
                        <h2>Vendor Signature</h2>

                        {vendor.signatureData ? (
                            <div style={{ marginTop: "16px" }}>
                                <img
                                    src={vendor.signatureData}
                                    alt="Vendor uploaded signature"
                                    style={{
                                        maxWidth: "280px",
                                        maxHeight: "120px",
                                        objectFit: "contain",
                                        padding: "12px",
                                        border: "1px solid #ddd",
                                        borderRadius: "8px",
                                        background: "#fff"
                                    }}
                                />
                                {vendor.signatureFileName && (
                                    <p className="muted">
                                        {vendor.signatureFileName}
                                    </p>
                                )}
                            </div>
                        ) : (
                            <p className="muted">Vendor signature not available.</p>
                        )}
                    </section>


                    {/* FORWARD TO ACCOUNTS */}
                    {invoice.status === "approved" && (
                        <section className="invoice-form-card">
                            <h2>Forward to Accounts</h2>

                            <p className="muted">
                                This invoice has been approved and is ready
                                to be forwarded.
                            </p>

                            <button
                                className="primary-button"
                                type="button"
                                disabled={saving}
                                onClick={() =>
                                    performAction(
                                        `/pm/invoices/${id}/forward`
                                    )
                                }
                            >
                                {saving
                                    ? "Please wait..."
                                    : "Forward to Accounts"}
                            </button>
                        </section>
                    )}

                    {selectedScreenshot && (
                        <div
                            className="screenshot-lightbox"
                            onClick={() => setSelectedScreenshot(null)}
                        >
                            <button
                                type="button"
                                className="lightbox-close"
                                onClick={() => setSelectedScreenshot(null)}
                            >
                                ×
                            </button>

                            <img
                                src={selectedScreenshot}
                                alt="Full size correction screenshot"
                                onClick={e => e.stopPropagation()}
                            />
                        </div>
                    )}


                </div>
            </div>
        </>

    );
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

export default PMInvoice;
