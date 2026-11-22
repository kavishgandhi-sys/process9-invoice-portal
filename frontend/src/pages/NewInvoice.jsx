
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { apiRequest } from "../services/api";

const createItem = () => ({
    id: Date.now() + Math.random(),
    projectName: "",
    taskName: "",
    description: "",
    workDate: new Date().toISOString().slice(0, 10),
    unitPrice: "",
    quantityWords: ""
});

function NewInvoice() {
    const navigate = useNavigate();

    const [profile, setProfile] = useState(null);

    const [invoiceMonth, setInvoiceMonth] = useState(
        new Date().toISOString().slice(0, 7)
    );

    const [pmList, setPmList] = useState([]);
    const [selectedPmIds, setSelectedPmIds] = useState([]);

    const [terms, setTerms] = useState(
        "Payment as per agreed terms."
    );

    const [items, setItems] = useState([createItem()]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        const loadProfile = async () => {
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
                    ...data.profile
                });
            } catch (err) {
                setError(err.message);
            } finally {
                setLoading(false);
            }
            const pmData = await apiRequest("/vendor/pms");
            setPmList(pmData.pms || []);
        };

        loadProfile();
    }, [navigate]);

    const updateItem = (id, field, value) => {
        setItems(current =>
            current.map(item =>
                item.id === id ? { ...item, [field]: value } : item
            )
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

    const formatCurrency = (amount) =>
        new Intl.NumberFormat("en-IN", {
            style: "currency",
            currency: "INR",
            minimumFractionDigits: 2
        }).format(amount);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError("");
        if (selectedPmIds.length === 0) {
            setError("Please select at least one Project Manager.");
            return;
        }

        const selectedPmNames = pmList
            .filter(pm => selectedPmIds.includes(pm.id))
            .map(pm => pm.fullName);

        const kindAttn = selectedPmNames.join(", ");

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
                setError(`Please complete all valid details in line ${index + 1}.`);
                return;
            }
        }

        setSaving(true);

        try {
            const result = await apiRequest("/vendor/invoices", {
                method: "POST",
                body: JSON.stringify({
                    invoiceMonth,
                    kindAttn,
                    terms,
                    items: items.map(({ id, ...item }) => ({
                        ...item,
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
        return <div className="invoice-page">Loading vendor details...</div>;
    }

    if (!profile) {
        return (
            <div className="invoice-page">
                {error || "Vendor profile is required."}
                <p><Link to="/vendor/profile">Complete profile</Link></p>
            </div>
        );
    }

    return (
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
                    </div>

                    <div>
                        <span className="invoice-label">FROM</span>
                        <h3>{profile.fullName}</h3>
                        <p>{profile.address}</p>
                        <p><strong>PAN:</strong> {profile.panNumber}</p>
                        <p>{profile.email}</p>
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



                            <div className="field full-width pm-selection-field">
                                <label>Project Assigned By / Kind Attn</label>

                                <p className="muted">
                                    Select all Project Managers who assigned the project.
                                </p>

                                {pmList.length === 0 ? (
                                    <p className="muted">No active Project Managers available.</p>
                                ) : (
                                    <div className="pm-checkbox-grid">
                                        {pmList.map((pm) => (
                                            <label className="pm-checkbox-option" key={pm.id}>
                                                <input
                                                    type="checkbox"
                                                    checked={selectedPmIds.includes(pm.id)}
                                                    onChange={(e) => {
                                                        setSelectedPmIds((current) =>
                                                            e.target.checked
                                                                ? [...current, pm.id]
                                                                : current.filter((id) => id !== pm.id)
                                                        );
                                                    }}
                                                />
                                                <span>{pm.fullName}</span>
                                            </label>
                                        ))}
                                    </div>
                                )}
                            </div>



                        </div>
                    </section>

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
                                            onChange={e => updateItem(item.id, "projectName", e.target.value)}
                                            placeholder="Enter project name"
                                            required
                                        />
                                    </div>

                                    <div className="field">
                                        <label>Task Name</label>
                                        <input
                                            value={item.taskName}
                                            onChange={e => updateItem(item.id, "taskName", e.target.value)}
                                            placeholder="e.g. Translation / Review"
                                            required
                                        />
                                    </div>

                                    <div className="field full-width">
                                        <label>Description — File Name / Client Name / Date</label>
                                        <input
                                            value={item.description}
                                            onChange={e => updateItem(item.id, "description", e.target.value)}
                                            placeholder="Enter file name or client name"
                                            required
                                        />
                                    </div>

                                    <div className="field">
                                        <label>Work Date</label>
                                        <input
                                            type="date"
                                            value={item.workDate}
                                            onChange={e => updateItem(item.id, "workDate", e.target.value)}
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
                                            onChange={e => updateItem(item.id, "unitPrice", e.target.value)}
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
                                            onChange={e => updateItem(item.id, "quantityWords", e.target.value)}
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

                    {error && <div className="error-message">{error}</div>}

                    <div className="invoice-submit-row">
                        <Link to="/vendor/invoices" className="secondary-button">
                            Cancel
                        </Link>

                        <button
                            type="submit"
                            className="primary-button"
                            disabled={saving}
                        >
                            {saving ? "Submitting..." : "Submit Invoice"}
                        </button>
                    </div>

                </form>
            </div>
        </div>
    );
}

export default NewInvoice;
