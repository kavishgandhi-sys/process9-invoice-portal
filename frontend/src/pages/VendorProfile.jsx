
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "../services/api";

const initialForm = {
  fullName: "",
  vendorType: "",
  organizationType: "",
  address: "",
  panNumber: "",
  accountHolderName: "",
  bankName: "",
  bankAccountNumber: "",
  ifscCode: "",
  bankBranch: "",
  bankCity: "",
  accountType: ""
};

function VendorProfile() {
  const [form, setForm] = useState(initialForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    const loadProfile = async () => {
      try {
        const data = await apiRequest("/vendor/profile");

        setForm({
          ...initialForm,
          fullName: data.fullName || "",
          ...(data.profile || {})
        });
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    loadProfile();
  }, []);

  const handleChange = (e) => {
    const { name, value } = e.target;

    setForm(prev => ({
      ...prev,
      [name]:
        name === "panNumber" || name === "ifscCode"
          ? value.toUpperCase()
          : value
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    setError("");
    setSuccess("");
    setSaving(true);

    try {
      const data = await apiRequest("/vendor/profile", {
        method: "PUT",
        body: JSON.stringify(form)
      });

      setForm({
        ...initialForm,
        ...data.profile
      });

      setSuccess(data.message);

    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="profile-page">Loading profile...</div>;
  }

  return (
    <div className="profile-page">
      <div className="profile-container">

        <header className="profile-header">
          <div>
            <span className="eyebrow">VENDOR ACCOUNT</span>
            <h1>My Profile</h1>
            <p>Manage your business and payment information.</p>
          </div>

          <Link
            to="/vendor/dashboard"
            className="secondary-button"
          >
            Back to Dashboard
          </Link>
        </header>

        <form className="profile-card" onSubmit={handleSubmit}>

          <h2>Basic Information</h2>
          <p className="muted">
            Enter your registered vendor details.
          </p>

          <div className="profile-grid">

            <div className="field">
              <label>Full Name</label>
              <input
                name="fullName"
                value={form.fullName}
                onChange={handleChange}
                required
              />
            </div>

            <div className="field">
              <label>Vendor Type</label>
              <input
                name="vendorType"
                placeholder="e.g. Translator, Reviewer"
                value={form.vendorType}
                onChange={handleChange}
                required
              />
            </div>

            <div className="field">
              <label>Organization Type</label>
              <select
                name="organizationType"
                value={form.organizationType}
                onChange={handleChange}
                required
              >
                <option value="">Select organization type</option>
                <option value="individual">Individual</option>
                <option value="company">Company</option>
              </select>
            </div>

            <div className="field">
              <label>PAN Number</label>
              <input
                name="panNumber"
                placeholder="ABCDE1234F"
                maxLength={10}
                value={form.panNumber}
                onChange={handleChange}
                required
              />
            </div>

            <div className="field full-width">
              <label>Address</label>
              <textarea
                name="address"
                rows="3"
                placeholder="Enter your complete address"
                value={form.address}
                onChange={handleChange}
                required
              />
            </div>

          </div>

          <div className="profile-divider" />

          <h2>Bank Details</h2>
          <p className="muted">
            Enter the bank account details for vendor payments.
          </p>

          <div className="profile-grid">

            <div className="field">
              <label>Name (Account Holder)</label>
              <input
                name="accountHolderName"
                value={form.accountHolderName}
                onChange={handleChange}
                required
              />
            </div>

            <div className="field">
              <label>Account Number</label>
              <input
                name="bankAccountNumber"
                inputMode="numeric"
                value={form.bankAccountNumber}
                onChange={handleChange}
                required
              />
            </div>

            <div className="field">
              <label>Bank IFSC Code</label>
              <input
                name="ifscCode"
                maxLength={11}
                placeholder="e.g. HDFC0001234"
                value={form.ifscCode}
                onChange={handleChange}
                required
              />
            </div>

            <div className="field">
              <label>Bank Name</label>
              <input
                name="bankName"
                value={form.bankName}
                onChange={handleChange}
                required
              />
            </div>

            <div className="field">
              <label>Branch</label>
              <input
                name="bankBranch"
                value={form.bankBranch}
                onChange={handleChange}
                required
              />
            </div>

            <div className="field">
              <label>City</label>
              <input
                name="bankCity"
                value={form.bankCity}
                onChange={handleChange}
                required
              />
            </div>

            <div className="field">
              <label>Account Type</label>
              <input
                name="accountType"
                placeholder="e.g. Savings or Current"
                value={form.accountType}
                onChange={handleChange}
                required
              />
            </div>

          </div>

          {error && <div className="error-message">{error}</div>}
          {success && <div className="success-message">{success}</div>}

          <div className="profile-actions">
            <button
              className="primary-button"
              type="submit"
              disabled={saving}
            >
              {saving ? "Saving..." : "Save Profile"}
            </button>
          </div>

        </form>
      </div>
    </div>
  );
}

export default VendorProfile;
