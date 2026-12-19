import { useState } from "react";
import { useLocation } from "wouter";
import { X } from "lucide-react";
import { api } from "../lib/api";
import { COMPANY_NAME } from "../Constants";
import "../css/Login.css";

const ForgotPassword = () => {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [, setLocation] = useLocation();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setMessage("");

    try {
      await api.forgotPassword({ email });
      setMessage(
        "If an account with that email exists, a password reset link has been sent."
      );
    } catch (err: any) {
      setError(err?.message || "An error occurred. Please try again.");
    }
  };

  return (
    <div className="login-bg login-bg--login">
      <main className="login-stage">
        <div className="login-card login-card--login">
          <button
            type="button"
            className="login-close"
            aria-label="Close forgot password"
            onClick={() => setLocation("/login")}
          >
            <X size={28} />
          </button>

          <div className="login-card__title">Forgot Password</div>

          <form className="login-form login-form--login" onSubmit={handleSubmit}>
            <p style={{ fontSize: "14px", color: "#6c6c6c", textAlign: "center", margin: "0 0 4px" }}>
              Enter your email address and we'll send you a link to reset your password.
            </p>

            <label className="login-field">
              <span className="sr-only">Email</span>
              <div className="login-input-wrap login-input-wrap--login">
                <input
                  id="email"
                  className="login-input login-input--login"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  placeholder="Enter your email"
                  required
                />
              </div>
            </label>

            {message && (
              <div
                style={{
                  color: "#2e7d32",
                  background: "#e8f5e9",
                  border: "1px solid #c8e6c9",
                  borderRadius: 4,
                  padding: "8px 12px",
                  textAlign: "center",
                }}
              >
                {message}
              </div>
            )}
            {error && <div className="login-warning login-warning--login">{error}</div>}

            <button className="login-btn login-btn--login" type="submit">
              Send Reset Link
            </button>

            <div className="forgot-back-row">
              <span>Back to</span>
              <button type="button" className="forgot-back-link" onClick={() => setLocation("/login")}>
                Sign in
              </button>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
};

export default ForgotPassword;
