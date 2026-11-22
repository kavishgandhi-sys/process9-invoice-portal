
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { apiRequest } from "../services/api";

function VendorCorrection() {
    const { id } = useParams();
    const navigate = useNavigate();

    const [invoice, setInvoice] = useState(null);
    const [items, setItems] = useState([]);
    const [comments, setComments] = useState([]);

    const [kindAttn, setKindAttn] = useState("");
    const [terms, setTerms] = useState("");

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [selectedScreenshot, setSelectedScreenshot] = useState(null);

    useEffect(() => {
        const loadInvoice = async () => {
            try {
                const data = await apiRequest(`/vendor/invoices/${id}`);

                if (data.invoice.status !== "correction_required") {
                    setError("This invoice is not currently awaiting corrections.");
                    setLoading(false);
                    return;
                }

                setInvoice(data.invoice);
                setComments(data.comments || []);
                setKindAttn(data.invoice.kind_attn || "");
                setTerms(data.invoice.terms || "");

                setItems(
                    data.items.map(item => ({
                        id: item.id,
                        projectName: item.project_name || "",
                        taskName: item.task_name || "",
                        description: item.description || "",
                        workDate: String(item.work_date).slice(0, 10),
                        unitPrice: String(item.unit_price),
                        quantityWords: String(item.quantity_words)
                    }))
                );

            } catch (err) {
                setError(err.message);
            } finally {
                setLoading(false);
            }
        };

        loadInvoice();
    }, [id]);

    const updateItem = (itemId, field, value) => {
        setItems(current =>
            current.map(item =>
                item.id === itemId
                    ? { ...item, [field]: value }
                    : item
            )
        );
    };

    const addItem = () => {
        setItems(current => [
            ...current,
            {
                id: `new-${Date.now()}-${Math.random()}`,
                projectName: "",
                taskName: "",
                description: "",
                workDate: new Date().toISOString().slice(0, 10),
                unitPrice: "",
                quantityWords: ""
            }
        ]);
    };

    const removeItem = itemId => {
        setItems(current =>
            current.length > 1
                ? current.filter(item => item.id !== itemId)
                : current
        );
    };

    const getLineTotal = item => {
        const rate = Number(item.unitPrice);
        const words = Number(item.quantityWords);

        if (
            item.unitPrice === "" ||
            item.quantityWords === "" ||
            !Number.isFinite(rate) ||
            !Number.isInteger(words) ||
            rate < 0 ||
            words <= 0
        ) {
            return 0;
        }

        return Math.round(
            (rate * words + Number.EPSILON) * 100
        ) / 100;
    };

    const totalAmount = items.reduce(
        (sum, item) => sum + getLineTotal(item),
        0
    );

    const formatMoney = amount =>
        new Intl.NumberFormat("en-IN", {
            style: "currency",
            currency: "INR",
            minimumFractionDigits: 2
        }).format(amount);

    const handleResubmit = async event => {
        event.preventDefault();
        setError("");
        setSuccess("");

        if (!kindAttn.trim()) {
            setError("Project Assigned By is required.");
            return;
        }

        for (const [index, item] of items.entries()) {
            if (
                !item.projectName.trim() ||
                !item.taskName.trim() ||
                !item.description.trim() ||
                !item.workDate ||
                item.unitPrice === "" ||
                item.quantityWords === "" ||
                !Number.isFinite(Number(item.unitPrice)) ||
                Number(item.unitPrice) < 0 ||
                !Number.isInteger(Number(item.quantityWords)) ||
                Number(item.quantityWords) <= 0
            ) {
                setError(`Please complete valid details in item ${index + 1}.`);
                return;
            }
        }

        setSaving(true);

        try {
            const result = await apiRequest(
                `/vendor/invoices/${id}/resubmit`,
                {
                    method: "PUT",
                    body: JSON.stringify({
                        kindAttn,
                        terms,
                        items: items.map(({ id: itemId, ...item }) => ({
                            ...item,
                            unitPrice: Number(item.unitPrice),
                            quantityWords: Number(item.quantityWords)
                        }))
                    })
                }
            );

            setSuccess(result.message);

            navigate("/vendor/invoices", {
                replace: true,
                state: {
                    message: `${result.invoice.invoiceNumber} has been corrected and resubmitted.`
                }
            });

        } catch (err) {
            setError(err.message);
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return <div className="invoice-page">Loading invoice...</div>;
    }

    if (!invoice) {
        return (
            <div className="invoice-page">
                <div className="invoice-container">
                    <div className="error-message">
                        {error || "Invoice not found."}
                    </div>
                    <Link to="/vendor/invoices">Back to My Invoices</Link>
                </div>
            </div>
        );
    }

    return (
        <div className="invoice-page">
            <div className="invoice-container">

                <header className="invoice-page-header">
                    <div>
                        <span className="eyebrow">VENDOR WORKSPACE</span>
                        <h1>Correct Invoice</h1>
                        <p className="muted">
                            Invoice No.: {invoice.invoice_number}
                        </p>
                    </div>

                    <Link to="/vendor/invoices" className="secondary-button">
                        Back to Invoices
                    </Link>
                </header>

                <div className="correction-banner">
                    <strong>Correction Required</strong>
                    <p>
                        Your Project Manager has requested changes.
                        Review the messages below, update the invoice and resubmit it.
                    </p>
                </div>

                <section className="invoice-form-card">
                    <h2>Messages from Project Manager</h2>

                    {comments.length === 0 ? (
                        <p className="muted">No messages available.</p>
                    ) : (
                        <div className="comment-list">
                            {comments.map(comment => (
                                <div className="comment-card" key={comment.id}>
                                    <div className="comment-heading">
                                        <strong>{comment.author_name}</strong>
                                        <span className="invoice-status">
                                            {comment.comment_type === "system"
                                                ? "System Update"
                                                : "Project Manager"}
                                        </span>
                                    </div>

                                    <p>{comment.message}</p>

                                    {comment.attachments?.length > 0 && (
                                        <div className="comment-attachments">
                                            <strong>PM Attached Screenshots</strong>

                                            <div className="screenshot-grid">
                                                {comment.attachments.map(image => {
                                                    const imageSrc =
                                                        `data:${image.mime_type};base64,${image.file_data}`;

                                                    return (
                                                        <div
                                                            className="screenshot-preview"
                                                            key={image.id}
                                                        >
                                                            <button
                                                                type="button"
                                                                className="screenshot-image-button"
                                                                onClick={() => setSelectedScreenshot(imageSrc)}
                                                            >
                                                                <img
                                                                    src={imageSrc}
                                                                    alt={image.file_name || "PM screenshot"}
                                                                />
                                                            </button>

                                                            <small>{image.file_name}</small>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}



                                    <small className="muted">
                                        {new Date(comment.created_at).toLocaleString("en-IN")}
                                    </small>
                                </div>
                            ))}
                        </div>
                    )}
                </section>

                <form onSubmit={handleResubmit}>

                    <section className="invoice-form-card">
                        <h2>Invoice Information</h2>

                        <div className="invoice-form-grid">
                            <div className="field">
                                <label>Invoice Number</label>
                                <input
                                    value={invoice.invoice_number || ""}
                                    readOnly
                                />
                            </div>

                            <div className="field">
                                <label>Project Assigned By / Kind Attn</label>
                                <input
                                    value={kindAttn}
                                    onChange={e => setKindAttn(e.target.value)}
                                    required
                                />
                            </div>
                        </div>
                    </section>

                    <section className="invoice-form-card">
                        <div className="invoice-section-heading">
                            <div>
                                <h2>Update Invoice Items</h2>
                                <p className="muted">
                                    Make the corrections requested by your Project Manager.
                                </p>
                            </div>

                            <button
                                type="button"
                                className="secondary-button"
                                onClick={addItem}
                            >
                                + Add Item
                            </button>
                        </div>

                        {items.map((item, index) => (
                            <div className="invoice-item-card" key={item.id}>
                                <div className="invoice-item-heading">
                                    <h3>Item {index + 1}</h3>

                                    {items.length > 1 && (
                                        <button
                                            type="button"
                                            className="remove-item-button"
                                            onClick={() => removeItem(item.id)}
                                        >
                                            Remove
                                        </button>
                                    )}
                                </div>

                                <div className="invoice-form-grid">
                                    <div className="field">
                                        <label>Project Name</label>
                                        <input
                                            value={item.projectName}
                                            onChange={e =>
                                                updateItem(item.id, "projectName", e.target.value)
                                            }
                                            required
                                        />
                                    </div>

                                    <div className="field">
                                        <label>Task Name</label>
                                        <input
                                            value={item.taskName}
                                            onChange={e =>
                                                updateItem(item.id, "taskName", e.target.value)
                                            }
                                            required
                                        />
                                    </div>

                                    <div className="field full-width">
                                        <label>Description</label>
                                        <input
                                            value={item.description}
                                            onChange={e =>
                                                updateItem(item.id, "description", e.target.value)
                                            }
                                            required
                                        />
                                    </div>

                                    <div className="field">
                                        <label>Work Date</label>
                                        <input
                                            type="date"
                                            value={item.workDate}
                                            onChange={e =>
                                                updateItem(item.id, "workDate", e.target.value)
                                            }
                                            required
                                        />
                                    </div>

                                    <div className="field">
                                        <label>Unit Price (Rs.)</label>
                                        <input
                                            type="number"
                                            min="0"
                                            step="0.0001"
                                            value={item.unitPrice}
                                            onChange={e =>
                                                updateItem(item.id, "unitPrice", e.target.value)
                                            }
                                            required
                                        />
                                    </div>

                                    <div className="field">
                                        <label>Qty (Words)</label>
                                        <input
                                            type="number"
                                            min="1"
                                            step="1"
                                            value={item.quantityWords}
                                            onChange={e =>
                                                updateItem(item.id, "quantityWords", e.target.value)
                                            }
                                            required
                                        />
                                    </div>

                                    <div className="field">
                                        <label>Price (Rs.)</label>
                                        <div className="calculated-price">
                                            {formatMoney(getLineTotal(item))}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        ))}

                        <div className="invoice-total">
                            <span>Revised Invoice Total</span>
                            <strong>{formatMoney(totalAmount)}</strong>
                        </div>
                    </section>

                    <section className="invoice-form-card">
                        <h2>Terms</h2>

                        <div className="field">
                            <label>Payment / Invoice Terms</label>
                            <textarea
                                rows="3"
                                value={terms}
                                onChange={e => setTerms(e.target.value)}
                            />
                        </div>
                    </section>

                    {error && <div className="error-message">{error}</div>}
                    {success && <div className="success-message">{success}</div>}

                    <div className="invoice-submit-row">
                        <Link
                            to="/vendor/invoices"
                            className="secondary-button"
                        >
                            Cancel
                        </Link>

                        <button
                            type="submit"
                            className="primary-button"
                            disabled={saving}
                        >
                            {saving ? "Resubmitting..." : "Resubmit Invoice"}
                        </button>
                    </div>
                </form>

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
                            alt="Full size PM correction screenshot"
                            onClick={e => e.stopPropagation()}
                        />
                    </div>
                )}

            </div>
        </div>
    );
}

export default VendorCorrection;
