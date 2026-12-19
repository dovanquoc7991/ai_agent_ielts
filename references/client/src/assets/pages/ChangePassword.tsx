import { useState } from "react";
import { useLocation } from "wouter";
import { Eye, EyeOff, X } from "lucide-react";
import { useAuth } from "../hooks/use-auth";
import { COMPANY_NAME } from "../Constants";
import "../css/Login.css";

const ChangePassword = () => {
  const { changePassword } = useAuth();
  const [, setLocation] = useLocation();

  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [warning, setWarning] = useState("");
  const [success, setSuccess] = useState("");
  const [showOldPassword, setShowOldPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);

  const getShortMessage = (msg?: string) => {
    if (!msg) return "";
    return msg.split(".")[0];
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setWarning("");
    setSuccess("");

    try {
      const res = await changePassword(oldPassword, newPassword);
      if (res.success) {
        setSuccess("Password updated successfully.");
      } else {
        setWarning(getShortMessage(res.message) || "Update password failed.");
      }
    } catch (err: any) {
      setWarning(getShortMessage(err.message) || "Update password failed.");
    }
  };

  return (
    <div className="login-bg login-bg--login">

      <main className="login-stage">
        <div className="login-card login-card--login change-password-card">
          <button
            type="button"
            className="login-close"
            aria-label="Close change password"
            onClick={() => setLocation("/home")}
          >
            <X size={28} />
          </button>

          <div className="login-card__title change-password-title">Change Password</div>

          <form className="login-form login-form--login" onSubmit={handleSubmit}>
            <label className="login-field">
              <span className="sr-only">Old Password</span>
              <div className="login-input-wrap login-input-wrap--login">
                <input
                  className="login-input login-input--login change-password-input"
                  type={showOldPassword ? "text" : "password"}
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  autoComplete="current-password"
                  placeholder="Enter old password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowOldPassword(!showOldPassword)}
                  className="login-password-toggle login-password-toggle--login"
                  aria-label={showOldPassword ? "Hide old password" : "Show old password"}
                >
                  {showOldPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </label>

            <label className="login-field">
              <span className="sr-only">New Password</span>
              <div className="login-input-wrap login-input-wrap--login">
                <input
                  className="login-input login-input--login change-password-input"
                  type={showNewPassword ? "text" : "password"}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  autoComplete="new-password"
                  placeholder="Enter new password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword(!showNewPassword)}
                  className="login-password-toggle login-password-toggle--login"
                  aria-label={showNewPassword ? "Hide new password" : "Show new password"}
                >
                  {showNewPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </label>

            {warning && <div className="login-warning login-warning--login">{warning}</div>}
            {success && (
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
                {success}
              </div>
            )}

            <button type="submit" className="login-btn login-btn--login">
              Update Password
            </button>
          </form>
        </div>
      </main>
    </div>
  );
};

export default ChangePassword;
