
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const user = await login(email, password);
      navigate(`/${user.role}/dashboard`, { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <section className="auth-brand-panel">
        <div className="brand">
          <div className="brand-logo">P9</div>
          <span>Process9</span>
        </div>

        <div className="brand-content">
          <span className="eyebrow">BILLING MANAGEMENT SYSTEM</span>
          <h1>One platform for all your billing operations.</h1>
          <p>
            Submit, review, approve and track invoices
            through a centralized workspace.
          </p>
          <div className="feature-list">
            <p>✓ Simple invoice submission</p>
            <p>✓ Transparent approval workflow</p>
            <p>✓ Centralized payment tracking</p>
          </div>
        </div>

        <small>© 2026 Process9. All rights reserved.</small>
      </section>

      <section className="auth-form-panel">
        <div className="auth-form">
          <div className="mobile-brand brand">
            <div className="brand-logo">P9</div>
            <span>Process9</span>
          </div>

          <h2>Welcome back</h2>
          <p className="muted">
            Sign in using your registered email address.
          </p>

          {location.state?.message && (
            <div className="success-message">
              {location.state.message}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <label>Email Address</label>
            <input
              type="email"
              placeholder="Enter your email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />

            <label>Password</label>
            <input
              type="password"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />

            {error && <div className="error-message">{error}</div>}

            <button className="primary-button" disabled={loading}>
              {loading ? "Signing in..." : "Sign in"}
            </button>
          </form>

          <p className="auth-bottom">
            Are you a new vendor? <Link to="/register">Register here</Link>
          </p>
          <p className="muted support-text">
            Having trouble signing in? Contact your administrator.
          </p>
        </div>
      </section>
    </div>
  );
}

export default Login;
