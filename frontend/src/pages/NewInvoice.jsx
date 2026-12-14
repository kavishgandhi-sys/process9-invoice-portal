
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { apiRequest } from "../services/api";
import Process9Header from "../components/Process9Header";

const createItem = () => ({
    id: Date.now() + Math.random(),
    projectName: "",
    taskName: "",
    sourceLanguage: "English",
    targetLanguage: "",
    assignedPmIds: [],
    unitPrice: "",
    quantityWords: ""
});

const normalizeLanguages = (value) => {
    if (Array.isArray(value)) {
        return [...new Set(
            value.map(language => String(language).trim()).filter(Boolean)
        )];
    }

    if (typeof value === "string" && value.trim()) {
        try {
            const parsed = JSON.parse(value);

            if (Array.isArray(parsed)) {
                return [...new Set(
                    parsed.map(language => String(language).trim()).filter(Boolean)
                )];
            }
        } catch {
            return value.split(",").map(language => language.trim()).filter(Boolean);
        }
    }

    return [];
};

function NewInvoice() {
    const navigate = useNavigate();

    const [profile, setProfile] = useState(null);
    const [invoiceMonth, setInvoiceMonth] = useState(
        new Date().toISOString().slice(0, 7)
    );
    const [pmList, setPmList] = useState([]);
    const [terms, setTerms] = useState("Payment as per agreed terms.");
    const [openPmDropdownItemId, setOpenPmDropdownItemId] = useState(null);
    const [items, setItems] = useState([createItem()]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [showPreview, setShowPreview] = useState(false);
    const [openTargetDropdownItemId, setOpenTargetDropdownItemId] = useState(null);

    useEffect(() => {
        const loadData = async () => {
            try {
                const data = await apiRequest("/vendor/profile");

                if (!data.profile) {
                    navigate("/vendor/profile", {
                        replace: true,
                        state: {
                            message: "Please complete your vendor profile before creating an invoice."
                        }
                    });
                    return;
                }

                setProfile({
                    fullName: data.fullName,
                    email: data.email,
                    ...data.profile,
                    languages: normalizeLanguages(data.profile.languages)
                });

                const pmData = await apiRequest("/vendor/pms");
                setPmList(pmData.pms || []);

            } catch (err) {
                setError(err.message);
            } finally {
                setLoading(false);
            }
        };

        loadData();
    }, [navigate]);

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (!event.target.closest(".pm-dropdown")) {
                setOpenPmDropdownItemId(null);
            }

            if (!event.target.closest(".target-language-dropdown")) {
                setOpenTargetDropdownItemId(null);
            }
        };

        document.addEventListener("mousedown", handleClickOutside);

        return () => {
            document.removeEventListener("mousedown", handleClickOutside);
        };
    }, []);

    const updateItem = (id, field, value) => {
        setItems(current =>
            current.map(item =>
                item.id === id ? { ...item, [field]: value } : item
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
                        : item.assignedPmIds.filter(id => id !== selectedId)
                };
            })
        );
    };

    const addItem = () => {
        setItems(current => [...current, createItem()]);
    };

    const removeItem = (id) => {
        setItems(current =>
            current.length > 1
                ? current.filter(item => item.id !== id)
                : current
        );
    };

    const getLineTotal = (item) => {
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

        return Math.round((rate * words + Number.EPSILON) * 100) / 100;
    };

    const totalAmount = items.reduce(
        (sum, item) => sum + getLineTotal(item),
        0
    );

    // Only show items with some entered invoice details in the preview
    const previewItems = items.filter(item =>
        item.projectName.trim() ||
        item.unitPrice !== "" ||
        item.quantityWords !== ""
    );

    const formatCurrency = (amount) =>
        new Intl.NumberFormat("en-IN", {
            style: "currency",
            currency: "INR",
            minimumFractionDigits: 2
        }).format(amount);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError("");


        for (const [index, item] of items.entries()) {
            if (
                !item.projectName.trim() ||
                !item.taskName.trim() ||
                !item.sourceLanguage.trim() ||
                !item.targetLanguage.trim() ||
                !item.assignedPmIds ||
                item.assignedPmIds.length === 0 ||
                item.unitPrice === "" ||
                item.quantityWords === "" ||
                !Number.isFinite(Number(item.unitPrice)) ||
                Number(item.unitPrice) < 0 ||
                !Number.isInteger(Number(item.quantityWords)) ||
                Number(item.quantityWords) <= 0
            ) {
                setError(
                    `Please complete all details in Item ${index + 1}, including Project Manager, Target Language, Unit Price and Word Count.`
                );
                return;
            }
        }


        if (!profile?.signatureData) {
            setError("Please upload your signature in Vendor Profile before submitting an invoice.");
            return;
        }

        setSaving(true);

        try {
            const result = await apiRequest("/vendor/invoices", {
                method: "POST",
                body: JSON.stringify({
                    invoiceMonth,
                    terms,
                    items: items.map(item => ({
                        projectName: item.projectName,
                        taskName: item.taskName,
                        sourceLanguage: item.sourceLanguage.trim(),
                        targetLanguage: item.targetLanguage.trim(),
                        assignedPmIds: item.assignedPmIds,
                        unitPrice: Number(item.unitPrice),
                        quantityWords: Number(item.quantityWords)
                    }))
                })
            });

            navigate("/vendor/invoices", {
                replace: true,
                state: {
                    message: `Invoice ${result.invoice.invoiceNumber} submitted successfully.`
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
                <div className="invoice-page">Loading vendor details...</div>
            </>
        );
    }

    if (!profile) {
        return (
            <>
                <Process9Header />
                <div className="invoice-page">
                    {error || "Vendor profile is required."}
                    <p>
                        <Link to="/vendor/profile">Complete profile</Link>
                    </p>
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
                            <h1>Create New Invoice</h1>
                            <p className="muted">
                                Enter your completed work details for this billing period.
                            </p>
                        </div>

                        <Link to="/vendor/invoices" className="secondary-button">
                            Back to Invoices
                        </Link>
                    </header>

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

                    <form onSubmit={handleSubmit}>

                        <section className="invoice-form-card">
                            <h2>Invoice Information</h2>

                            <div className="invoice-form-grid">
                                <div className="field">
                                    <label>Invoice Month</label>
                                    <input
                                        type="month"
                                        value={invoiceMonth}
                                        onChange={e => setInvoiceMonth(e.target.value)}
                                        required
                                    />
                                </div>
                            </div>
                        </section>

                        {/* LINE ITEM ENTRY */}

                        <section className="invoice-form-card">
                            <div className="invoice-section-heading">
                                <div>
                                    <h2>Invoice Line Items</h2>
                                    <p className="muted">
                                        Add each project or task separately.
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
                                                type="text"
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

                                            <div className="target-language-dropdown" style={{ position: "relative" }}>
                                                <button
                                                    type="button"
                                                    className="pm-dropdown-button"
                                                    onClick={() =>
                                                        setOpenTargetDropdownItemId(
                                                            openTargetDropdownItemId === item.id ? null : item.id
                                                        )
                                                    }
                                                    style={{ width: "100%" }}
                                                >
                                                    <span>
                                                        {item.targetLanguage || "Select Target Language"}
                                                    </span>
                                                    <span>⌄</span>
                                                </button>

                                                {openTargetDropdownItemId === item.id && (
                                                    <div className="pm-dropdown-options">
                                                        {profile.languages?.length > 0 ? (
                                                            profile.languages.map(language => (
                                                                <label
                                                                    key={language}
                                                                    className="pm-dropdown-option"
                                                                >
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={item.targetLanguage === language}
                                                                        onChange={() => {
                                                                            updateItem(
                                                                                item.id,
                                                                                "targetLanguage",
                                                                                item.targetLanguage === language
                                                                                    ? ""
                                                                                    : language
                                                                            );

                                                                            setOpenTargetDropdownItemId(null);
                                                                        }}
                                                                    />

                                                                    <span>{language}</span>
                                                                </label>
                                                            ))
                                                        ) : (
                                                            <p style={{ padding: "10px", margin: 0 }}>
                                                                No languages found. Please update your Vendor Profile.
                                                            </p>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        </div>


                                        <div className="field pm-selection-field">
                                            <label>Project Assigned By / Kind Attn</label>

                                            <div className="pm-dropdown">
                                                <button
                                                    type="button"
                                                    className="pm-dropdown-button"
                                                    onClick={() =>
                                                        setOpenPmDropdownItemId(
                                                            openPmDropdownItemId === item.id ? null : item.id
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
                                                            <label key={pm.id} className="pm-dropdown-option">
                                                                <input
                                                                    type="checkbox"
                                                                    checked={item.assignedPmIds.includes(String(pm.id))}
                                                                    onChange={e =>
                                                                        toggleItemPM(item.id, pm.id, e.target.checked)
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
                                                onWheel={e => e.currentTarget.blur()}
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
                                                onWheel={e => e.currentTarget.blur()}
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
                                <span>Total Invoice Amount</span>
                                <strong>{formatCurrency(totalAmount)}</strong>
                            </div>
                        </section>

                        {/* LIVE INVOICE PREVIEW */}



                        {/* BANK DETAILS */}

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

                            <p className="muted">
                                These details will be captured in the invoice from your saved profile.
                            </p>
                        </section>

                        {/* VENDOR SIGNATURE */}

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
                            <Link to="/vendor/invoices" className="secondary-button">
                                Cancel
                            </Link>

                            <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
                                <button
                                    type="button"
                                    className="secondary-button"
                                    disabled={previewItems.length === 0}
                                    onClick={() => setShowPreview(true)}
                                >
                                    Preview Invoice
                                </button>

                                <button
                                    type="submit"
                                    className="primary-button"
                                    disabled={saving || !profile?.signatureData}
                                >
                                    {saving ? "Submitting..." : "Submit Invoice"}
                                </button>
                            </div>
                        </div>

                    </form>
                    {showPreview && (
                        <div
                            onClick={() => setShowPreview(false)}
                            style={{
                                position: "fixed",
                                inset: 0,
                                background: "rgba(0,0,0,0.65)",
                                zIndex: 9999,
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                padding: "20px",
                                overflowY: "auto"
                            }}
                        >
                            <div
                                onClick={e => e.stopPropagation()}
                                style={{
                                    background: "#fff",
                                    width: "100%",
                                    maxWidth: "1000px",
                                    maxHeight: "90vh",
                                    overflowY: "auto",
                                    borderRadius: "12px",
                                    padding: "28px",
                                    color: "#222"
                                }}
                            >
                                <div style={{
                                    display: "flex",
                                    justifyContent: "space-between",
                                    alignItems: "center",
                                    marginBottom: "24px"
                                }}>
                                    <div>
                                        <h2 style={{ margin: 0 }}>Invoice Preview</h2>
                                        <p className="muted">Review your invoice before submitting.</p>
                                    </div>

                                    <button
                                        type="button"
                                        className="remove-item-button"
                                        onClick={() => setShowPreview(false)}
                                    >
                                        Close ✕
                                    </button>
                                </div>



                                <div style={{ margin: "24px 0" }}>
                                    <p>
                                        <strong>Invoice Month:</strong> {invoiceMonth}
                                    </p>
                                </div>

                                <div className="invoice-table-wrap">
                                    <table className="invoice-table">
                                        <thead>
                                            <tr>
                                                <th>S.No.</th>
                                                <th>Project Name</th>
                                                <th>Unit Price (Rs.)</th>
                                                <th>Qty (Words)</th>
                                                <th>Price (Rs.)</th>
                                            </tr>
                                        </thead>

                                        <tbody>
                                            {previewItems.map((item, index) => (
                                                <tr key={item.id}>
                                                    <td>{index + 1}</td>
                                                    <td>{item.projectName || "—"}</td>
                                                    <td>
                                                        {item.unitPrice !== ""
                                                            ? Number(item.unitPrice).toFixed(4)
                                                            : "—"}
                                                    </td>
                                                    <td>
                                                        {item.quantityWords !== ""
                                                            ? Number(item.quantityWords).toLocaleString("en-IN")
                                                            : "—"}
                                                    </td>
                                                    <td>{formatCurrency(getLineTotal(item))}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>

                                <div className="invoice-total" style={{ marginTop: "20px" }}>
                                    <span>Total Invoice Amount</span>
                                    <strong>{formatCurrency(totalAmount)}</strong>
                                </div>

                                <div style={{
                                    display: "flex",
                                    justifyContent: "flex-end",
                                    marginTop: "28px"
                                }}>
                                    <button
                                        type="button"
                                        className="primary-button"
                                        onClick={() => setShowPreview(false)}
                                    >
                                        Back to Invoice
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </>
    );
}

export default NewInvoice;
