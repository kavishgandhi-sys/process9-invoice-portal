
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "../services/api";
import Process9Header from "../components/Process9Header";

const initialForm = {
  fullName: "",
  vendorType: "",
  organizationType: "",
  address: "",
  panNumber: "",
  gstNumber: "",
  accountHolderName: "",
  bankName: "",
  bankAccountNumber: "",
  ifscCode: "",
  bankBranch: "",
  bankCity: "",
  accountType: "",
  languages: [],
};

const LANGUAGE_OPTIONS = [
  "Assamese", "Bengali", "Bodo", "Dogri","Gujarati",
  "Hindi", "Kannada", "Kashmiri", "Konkani", "Maithili", "Malayalam",
  "Manipuri", "Marathi", "Nepali", "Odia", "Punjabi", "Sanskrit",
  "Santali", "Sindhi", "Tamil", "Telugu", "Urdu",
];

const normalizeLanguages = (value) => {
  if (Array.isArray(value)) {
    return [...new Set(value.map((language) => String(language).trim()).filter(Boolean))];
  }

  if (typeof value === "string" && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) {
        return [...new Set(parsed.map((language) => String(language).trim()).filter(Boolean))];
      }
    } catch {
      return value.split(",").map((language) => language.trim()).filter(Boolean);
    }
  }

  return [];
};

function VendorProfile() {
  const [form, setForm] = useState(initialForm);
  const [signatureFile, setSignatureFile] = useState(null);
  const [signaturePreview, setSignaturePreview] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const signatureInputRef = useRef(null);
  const languageDropdownRef = useRef(null);

const [isLanguageDropdownOpen, setIsLanguageDropdownOpen] =
  useState(false);



  useEffect(() => {
    const loadProfile = async () => {
      try {
        const data = await apiRequest("/vendor/profile");

        setForm({
          ...initialForm,
          fullName: data.fullName || "",
          ...(data.profile || {}),
          languages: normalizeLanguages(data.profile?.languages)
        });

        setSignaturePreview(data.profile?.signatureData || "");
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    loadProfile();
  }, []);
useEffect(() => {
  const handleOutsideClick = (event) => {
    if (
      languageDropdownRef.current &&
      !languageDropdownRef.current.contains(event.target)
    ) {
      setIsLanguageDropdownOpen(false);
    }
  };

  document.addEventListener("mousedown", handleOutsideClick);
  document.addEventListener("touchstart", handleOutsideClick);

  return () => {
    document.removeEventListener("mousedown", handleOutsideClick);
    document.removeEventListener("touchstart", handleOutsideClick);
  };
}, []);

  const handleChange = (e) => {
    const { name, value } = e.target;

    setForm(prev => ({
      ...prev,
      [name]:
        name === "panNumber" ||
        name === "ifscCode" ||
        name === "gstNumber"
          ? value.toUpperCase()
          : value,
      ...(name === "organizationType" && value !== "company"
        ? { gstNumber: "" }
        : {})
    }));
  };

  const handleLanguageToggle = (language) => {
    setForm((prev) => {
      const selectedLanguages = normalizeLanguages(prev.languages);
      const languages = selectedLanguages.includes(language)
        ? selectedLanguages.filter((item) => item !== language)
        : [...selectedLanguages, language];

      return { ...prev, languages };
    });

    setError("");
    setSuccess("");
  };

  const handleSignatureChange = (e) => {
    const file = e.target.files?.[0];

    setError("");
    setSuccess("");

    if (!file) return;

    const allowedTypes = ["image/png", "image/jpeg"];

    if (!allowedTypes.includes(file.type)) {
      setError("Please upload a PNG or JPG signature image.");
      e.target.value = "";
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setError("Signature image must not exceed 2 MB.");
      e.target.value = "";
      return;
    }

    setSignatureFile(file);

    const reader = new FileReader();

    reader.onload = () => {
      setSignaturePreview(reader.result);
    };

    reader.onerror = () => {
      setError("Unable to preview signature image.");
      setSignatureFile(null);
    };

    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    setError("");
    setSuccess("");
    setSaving(true);

    try {
      const formData = new FormData();

      Object.entries(form).forEach(([key, value]) => {
        if (
          key !== "signatureData" &&
          key !== "signatureFileName" &&
          key !== "languages"
        ) {
          formData.append(key, value ?? "");
        }
      });

      // Send languages as JSON so the backend can parse it as a TEXT[] value.
      formData.append("languages", JSON.stringify(normalizeLanguages(form.languages)));

      if (signatureFile) {
        formData.append("signature", signatureFile);
      }

      const data = await apiRequest("/vendor/profile", {
        method: "PUT",
        body: formData
      });

      setForm({
        ...initialForm,
        ...data.profile,
        languages: normalizeLanguages(data.profile?.languages)
      });

      setSignaturePreview(data.profile?.signatureData || "");
      setSignatureFile(null);

      if (signatureInputRef.current) {
        signatureInputRef.current.value = "";
      }

      setSuccess(data.message);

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
      <div className="profile-page">Loading profile...</div>
    </>
  );
}

  return (
    <>
    <Process9Header />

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

            {form.organizationType === "company" && (
              <div className="field">
                <label>GST Number (If Applicable)</label>
                <input
                  name="gstNumber"
                  placeholder="e.g. 07ABCDE1234F1Z5"
                  maxLength={15}
                  value={form.gstNumber}
                  onChange={handleChange}
                />
              </div>
            )}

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

          
<div
  className="field full-width"
  style={{ marginTop: "20px" }}
>
  <label>Languages You Work In</label>

  <p className="muted" style={{ marginTop: "6px" }}>
    Select all languages you can work in.
    These will be available when you create an invoice.
  </p>

  <div
    ref={languageDropdownRef}
    style={{
      position: "relative",
      width: "100%",
      marginTop: "12px",
    }}
  >
    <button
      type="button"
      onClick={() =>
        setIsLanguageDropdownOpen((prev) => !prev)
      }
      style={{
        width: "100%",
        minHeight: "48px",
        padding: "12px 15px",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        background: "#ffffff",
        border: "1px solid #d1d5db",
        borderRadius: isLanguageDropdownOpen
          ? "10px 10px 0 0"
          : "10px",
        color: "#334155",
        fontSize: "14px",
        cursor: "pointer",
        textAlign: "left",
      }}
    >
      <span>
        {normalizeLanguages(form.languages).length > 0
          ? `${normalizeLanguages(form.languages).length} language(s) selected`
          : "Select languages"}
      </span>

      <span
        style={{
          fontSize: "12px",
          color: "#64748b",
        }}
      >
        {isLanguageDropdownOpen ? "▲" : "▼"}
      </span>
    </button>

    {isLanguageDropdownOpen && (
      <div
        style={{
          position: "absolute",
          top: "100%",
          left: 0,
          right: 0,
          zIndex: 100,
          display: "grid",
          gridTemplateColumns:
            "repeat(auto-fit, minmax(150px, 1fr))",
          gap: "5px 12px",
          padding: "14px",
          maxHeight: "260px",
          overflowY: "auto",
          background: "#ffffff",
          border: "1px solid #d1d5db",
          borderTop: "none",
          borderRadius: "0 0 10px 10px",
          boxShadow: "0 10px 25px rgba(0,0,0,0.10)",
        }}
      >
        {LANGUAGE_OPTIONS.map((language) => {
          const selected =
            normalizeLanguages(form.languages).includes(language);

          return (
            <label
              key={language}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "9px",
                padding: "9px",
                borderRadius: "7px",
                background: selected ? "#f1f5f9" : "#ffffff",
                color: "#334155",
                fontSize: "14px",
                fontWeight: 400,
                cursor: "pointer",
                transition: "background 0.2s",
              }}
            >
              <input
                type="checkbox"
                checked={selected}
                onChange={() => handleLanguageToggle(language)}
                style={{
                  width: "16px",
                  height: "16px",
                  margin: 0,
                  accentColor: "#2563eb",
                  cursor: "pointer",
                }}
              />

              <span>{language}</span>
            </label>
          );
        })}
      </div>
    )}
  </div>

  {normalizeLanguages(form.languages).length > 0 && (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: "8px",
        marginTop: "12px",
      }}
    >
      {normalizeLanguages(form.languages).map((language) => (
        <span
          key={language}
          style={{
            padding: "6px 11px",
            borderRadius: "20px",
            background: "#eff6ff",
            color: "#1d4ed8",
            fontSize: "12px",
            fontWeight: 500,
          }}
        >
          {language}
        </span>
      ))}
    </div>
  )}

  <small
    className="muted"
    style={{
      display: "block",
      marginTop: "8px",
    }}
  >
    {normalizeLanguages(form.languages).length} language(s) selected
  </small>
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

          <div className="profile-divider" />

          <h2>Vendor Signature</h2>
          <p className="muted">
            Upload your signature. It will automatically appear on your invoices.
          </p>

          <div className="field full-width">
            <label>Upload Signature (PNG/JPG)</label>

            <input
              ref={signatureInputRef}
              type="file"
              accept="image/png,image/jpeg"
              onChange={handleSignatureChange}
            />

            <small className="muted">
              Maximum file size: 2 MB.
            </small>

            {signaturePreview && (
              <div
                style={{
                  marginTop: "16px",
                  padding: "16px",
                  border: "1px solid #e2e8f0",
                  borderRadius: "10px",
                  background: "#ffffff",
                  maxWidth: "360px"
                }}
              >
                <p style={{ marginTop: 0, marginBottom: "10px" }}>
                  <strong>
                    {signatureFile ? "New Signature Preview" : "Current Signature"}
                  </strong>
                </p>

                <img
                  src={signaturePreview}
                  alt="Vendor signature preview"
                  style={{
                    maxWidth: "100%",
                    maxHeight: "120px",
                    objectFit: "contain",
                    display: "block"
                  }}
                />
              </div>
            )}

            {signatureFile && (
              <p className="muted">
                Selected file: {signatureFile.name}
              </p>
            )}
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
    </>
  );
}

export default VendorProfile;
