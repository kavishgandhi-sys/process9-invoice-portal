
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { apiRequest } from "../services/api";
import Process9Header from "../components/Process9Header";

const createItem = () => ({
    id: `new-${Date.now()}-${Math.random()}`,
    projectName: "",
    taskName: "",
    sourceLanguage: "",
    targetLanguage: "",
    assignedPmIds: [],
    unitPrice: "",
    quantityWords: ""
});

function VendorCorrection() {
    const { id } = useParams();
    const navigate = useNavigate();

    const [invoice, setInvoice] = useState(null);
    const [profile, setProfile] = useState(null);
    const [pmList, setPmList] = useState([]);
    const [items, setItems] = useState([]);
    const [comments, setComments] = useState([]);

    const [terms, setTerms] = useState("");
    const [openPmDropdownItemId, setOpenPmDropdownItemId] = useState(null);

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [selectedScreenshot, setSelectedScreenshot] = useState(null);
    const [allItems, setAllItems] = useState([]);

    useEffect(() => {
        const loadInvoice = async () => {
            try {
                const [invoiceData, profileData, pmData] = await Promise.all([
                    apiRequest(`/vendor/invoices/${id}`),
                    apiRequest("/vendor/profile"),
                    apiRequest("/vendor/pms")
                ]);

                if (invoiceData.invoice.status !== "correction_required") {
                    setError("This invoice is not currently awaiting corrections.");
                    return;
                }

                if (!profileData.profile) {
                    setError("Please complete your vendor profile.");
                    return;
                }

                const vendorProfile = {
                    fullName: profileData.fullName,
                    email: profileData.email,
                    ...profileData.profile
                };

                setInvoice(invoiceData.invoice);
                setProfile(vendorProfile);
                setPmList(pmData.pms || []);
                setComments(invoiceData.comments || []);
                setTerms(invoiceData.invoice.terms || "");

                let correctionIds = invoiceData.invoice.correction_item_ids || [];

                if (typeof correctionIds === "string") {
                    try {
                        correctionIds = JSON.parse(correctionIds);
                    } catch {
                        correctionIds = [];
                    }
                }

                if (!Array.isArray(correctionIds)) {
                    correctionIds = [];
                }

                correctionIds = correctionIds.map(String);

                const mappedItems = (invoiceData.items || []).map(item => {
                    let assignedPmIds = item.assigned_pm_ids || [];

                    if (typeof assignedPmIds === "string") {
                        try {
                            assignedPmIds = JSON.parse(assignedPmIds);
                        } catch {
                            assignedPmIds = [];
                        }
                    }

                    return {
                        id: String(item.id),
                        lineNumber: item.line_number,
                        projectName: item.project_name || "",
                        taskName: item.task_name || "",
                        sourceLanguage: item.source_language || "",
                        targetLanguage: item.target_language || "",
                        assignedPmIds: Array.isArray(assignedPmIds)
                            ? assignedPmIds.map(String)
                            : [],
                        unitPrice: String(item.unit_price ?? ""),
                        quantityWords: String(item.quantity_words ?? "")
                    };
                });

                const correctionItems = mappedItems.filter(item =>
                    correctionIds.includes(item.id)
                );

                if (correctionItems.length === 0) {
                    setError(
                        "No items have been selected for correction. Please contact your Project Manager."
                    );
                    return;
                }

                setAllItems(mappedItems);
                setItems(correctionItems);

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

    const toggleItemPM = (itemId, pmId, checked) => {
        const selectedId = String(pmId);

        setItems(current =>
            current.map(item => {
                if (item.id !== itemId) return item;

                return {
                    ...item,
                    assignedPmIds: checked
                        ? [...new Set([...item.assignedPmIds, selectedId])]
                        : item.assignedPmIds.filter(
                            selected => selected !== selectedId
                        )
                };
            })
        );
    };

    const addItem = () => {
        setItems(current => [...current, createItem()]);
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

    const totalAmount = allItems.reduce((sum, originalItem) => {
        const correctedItem = items.find(
            item => item.id === originalItem.id
        );

        return sum + getLineTotal(correctedItem || originalItem);
    }, 0);

    const formatCurrency = amount =>
        new Intl.NumberFormat("en-IN", {
            style: "currency",
            currency: "INR",
            minimumFractionDigits: 2
        }).format(amount);

    const handleResubmit = async event => {
        event.preventDefault();
        setError("");

        if (!profile?.signatureData) {
            setError(
                "Please upload your signature in Vendor Profile before resubmitting."
            );
            return;
        }

        if (items.length === 0) {
            setError("No items are available for correction.");
            return;
        }

        for (const [index, item] of items.entries()) {
            if (
                !item.projectName.trim() ||
                !item.taskName.trim() ||
                !item.sourceLanguage.trim() ||
                !item.targetLanguage.trim() ||
                item.unitPrice === "" ||
                item.quantityWords === "" ||
                !Number.isFinite(Number(item.unitPrice)) ||
                Number(item.unitPrice) < 0 ||
                !Number.isInteger(Number(item.quantityWords)) ||
                Number(item.quantityWords) <= 0
            ) {
                setError(
                    `Please complete all valid details in line ${item.lineNumber || index + 1}.`
                );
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
                        terms,
                        items: items.map(item => ({
                            id: item.id,
                            projectName: item.projectName.trim(),
                            taskName: item.taskName.trim(),
                            sourceLanguage: item.sourceLanguage.trim(),
                            targetLanguage: item.targetLanguage.trim(),
                            assignedPmIds: item.assignedPmIds,
                            unitPrice: Number(item.unitPrice),
                            quantityWords: Number(item.quantityWords)
                        }))
                    })
                }
            );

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
        return (
            <>
                <Process9Header />
                <div className="invoice-page">Loading invoice...</div>
            </>
        );
    }

    if (!invoice || !profile) {
        return (
            <>
                <Process9Header />
                <div className="invoice-page">
                    <div className="invoice-container">
                        <div className="error-message">
                            {error || "Invoice not found."}
                        </div>
                        <Link to="/vendor/invoices">Back to My Invoices</Link>
                    </div>
                </div>
            </>
        );
    }

    return (
        <>
            <Process9Header />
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

                        <Link
                            to="/vendor/invoices"
                            className="secondary-button"
                        >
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

                    <div className="invoice-info-card">
                        <div>
                            <span className="invoice-label">BILL TO</span>
                            <h3>Process Nine Technologies Pvt. Ltd.</h3>
                            <p>
                                Tower-B, UNITECH CYBER PARK, 1403, Sector 39,
                                Gurugram, Haryana 122003
                            </p>
                            <p>
                                <strong>GST No.:</strong> 06AAFCP9379M1ZL
                            </p>
                        </div>

                        <div>
                            <span className="invoice-label">FROM</span>
                            <h3>{profile.fullName}</h3>
                            <p>{profile.address}</p>
                            <p><strong>PAN:</strong> {profile.panNumber}</p>
                            <p>{profile.email}</p>

                            {profile.gstNumber && (
                                <p>
                                    <strong>GST No.:</strong> {profile.gstNumber}
                                </p>
                            )}
                        </div>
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
                                                                    onClick={() =>
                                                                        setSelectedScreenshot(imageSrc)
                                                                    }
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
                                    <label>Invoice Month</label>
                                    <input
                                        value={
                                            invoice.invoice_month
                                                ? String(invoice.invoice_month).slice(0, 7)
                                                : ""
                                        }
                                        readOnly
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
                                {/* <p className="muted">
    Only the items selected by your Project Manager are shown here.
    Approved items will remain unchanged.
</p> */}

                                {/* <button
                                    type="button"
                                    className="secondary-button"
                                    onClick={addItem}
                                >
                                    + Add Item
                                </button> */}
                            </div>

                            {items.map((item, index) => (
                                <div className="invoice-item-card" key={item.id}>
                                    <div className="invoice-item-heading">
                                        <h3>Item {item.lineNumber || index + 1}</h3>

                                        {/* {items.length > 1 && (
                                            <button
                                                type="button"
                                                className="remove-item-button"
                                                onClick={() => removeItem(item.id)}
                                            >
                                                Remove
                                            </button>
                                        )} */}
                                    </div>

                                    <div className="invoice-form-grid">

                                        <div className="field">
                                            <label>Project Name</label>
                                            <input
                                                value={item.projectName}
                                                onChange={e =>
                                                    updateItem(item.id, "projectName", e.target.value)
                                                }
                                                placeholder="Enter project name"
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
                                                placeholder="e.g. Translation / Review"
                                                required
                                            />
                                        </div>

                                        <div className="field">
                                            <label>Source Language</label>
                                            <input
                                                value={item.sourceLanguage}
                                                onChange={e =>
                                                    updateItem(item.id, "sourceLanguage", e.target.value)
                                                }
                                                placeholder="e.g. English"
                                                required
                                            />
                                        </div>

                                        <div className="field">
                                            <label>Target Language</label>
                                            <input
                                                value={item.targetLanguage}
                                                onChange={e =>
                                                    updateItem(item.id, "targetLanguage", e.target.value)
                                                }
                                                placeholder="e.g. Hindi"
                                                required
                                            />
                                        </div>

                                        <div className="field pm-selection-field">
                                            <label>Project Assigned By / Kind Attn</label>

                                            <div className="pm-dropdown">
                                                <button
                                                    type="button"
                                                    className="pm-dropdown-button"
                                                    onClick={() =>
                                                        setOpenPmDropdownItemId(
                                                            openPmDropdownItemId === item.id
                                                                ? null
                                                                : item.id
                                                        )
                                                    }
                                                >
                                                    <span>
                                                        {item.assignedPmIds.length > 0
                                                            ? pmList
                                                                .filter(pm =>
                                                                    item.assignedPmIds.includes(String(pm.id))
                                                                )
                                                                .map(pm => pm.fullName)
                                                                .join(", ")
                                                            : "Select Project Managers"}
                                                    </span>

                                                    <span>⌄</span>
                                                </button>

                                                {openPmDropdownItemId === item.id && (
                                                    <div className="pm-dropdown-options">
                                                        {pmList.map(pm => (
                                                            <label
                                                                key={pm.id}
                                                                className="pm-dropdown-option"
                                                            >
                                                                <input
                                                                    type="checkbox"
                                                                    checked={item.assignedPmIds.includes(String(pm.id))}
                                                                    onChange={e =>
                                                                        toggleItemPM(
                                                                            item.id,
                                                                            pm.id,
                                                                            e.target.checked
                                                                        )
                                                                    }
                                                                />
                                                                <span>{pm.fullName}</span>
                                                            </label>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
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
                                                placeholder="e.g. 0.50"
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
                                                placeholder="Enter word count"
                                                required
                                            />
                                        </div>

                                        <div className="field">
                                            <label>Price (Rs.) — Auto Calculated</label>
                                            <div className="calculated-price">
                                                {formatCurrency(getLineTotal(item))}
                                            </div>
                                        </div>

                                    </div>
                                </div>
                            ))}

                            <div className="invoice-total">
                                <span>Revised Invoice Total</span>
                                <strong>{formatCurrency(totalAmount)}</strong>
                            </div>
                        </section>

                        {/* <section className="invoice-form-card">
                        <h2>Terms</h2>

                        <div className="field">
                            <label>Payment / Invoice Terms</label>
                            <textarea
                                rows="3"
                                value={terms}
                                onChange={e => setTerms(e.target.value)}
                            />
                        </div>
                    </section> */}

                        <section className="invoice-form-card bank-summary">
                            <h2>Bank Details from Your Profile</h2>

                            <div className="invoice-form-grid">
                                <p><strong>Name:</strong> {profile.accountHolderName}</p>
                                <p><strong>Account Number:</strong> {profile.bankAccountNumber}</p>
                                <p><strong>Bank IFSC Code:</strong> {profile.ifscCode}</p>
                                <p><strong>Bank Name:</strong> {profile.bankName}</p>
                                <p><strong>Branch:</strong> {profile.bankBranch}</p>
                                <p><strong>City:</strong> {profile.bankCity}</p>
                                <p><strong>Account Type:</strong> {profile.accountType}</p>
                            </div>
                        </section>

                        <div style={{ marginTop: "20px" }}>
                            <p><strong>Vendor Signature</strong></p>

                            {profile.signatureData ? (
                                <img
                                    src={profile.signatureData}
                                    alt="Vendor Signature"
                                    style={{
                                        maxWidth: "200px",
                                        maxHeight: "90px",
                                        objectFit: "contain",
                                        display: "block",
                                        marginTop: "8px"
                                    }}
                                />
                            ) : (
                                <div className="error-message">
                                    Signature not uploaded. Please upload your signature in Vendor Profile.
                                    <Link
                                        to="/vendor/profile"
                                        style={{ display: "block", marginTop: "8px" }}
                                    >
                                        Go to Vendor Profile
                                    </Link>
                                </div>
                            )}
                        </div>

                        {error && <div className="error-message">{error}</div>}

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
                                disabled={saving || !profile.signatureData}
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
        </>
    );
}

export default VendorCorrection;
