import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { useLocation } from "wouter";
import { useAuth } from "@/assets/hooks/use-auth";
import { X } from "lucide-react";
import { COMPANY_NAME } from "../Constants";
import "../css/Register.css";

export default function Register() {
  const { register } = useAuth();
  const [, setLocation] = useLocation();

  const [showPassword, setShowPassword] = useState(false);
  const [registerError, setRegisterError] = useState("");
  const [registerSuccess, setRegisterSuccess] = useState("");

  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    email: "",
    password: ""
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await register(
        formData.firstName,
        formData.lastName,
        formData.email,
        formData.password
      );

      if (res.success) {
        setRegisterSuccess(res.message);
        setRegisterError("");
      } else {
        setRegisterError(res.message);
        setRegisterSuccess("");
      }
    } catch (error: any) {
      setRegisterError(error.message);
      setRegisterSuccess("");
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData(prev => ({
      ...prev,
      [e.target.name]: e.target.value
    }));
  };

  return (
    <div className="register-bg register-bg--signup">
      <main className="register-stage">
        <div className="register-card">
          <div className="register-card-accent" aria-hidden="true" />
          <button
            type="button"
            className="register-close"
            aria-label="Close register"
            onClick={() => setLocation("/home")}
          >
            <X size={28} />
          </button>

          <div className="register-title">Sign Up</div>

          <form onSubmit={handleSubmit} className="register-form">
            <div className="register-field-grid">
              <label className="register-field">
                <span className="register-field-label">First Name</span>
                <span className="sr-only">First Name</span>
                <input
                  name="firstName"
                  type="text"
                  placeholder="Your first name"
                  value={formData.firstName}
                  onChange={handleInputChange}
                  required
                  className="register-input"
                />
              </label>

              <label className="register-field">
                <span className="register-field-label">Last Name</span>
                <span className="sr-only">Last Name</span>
                <input
                  name="lastName"
                  type="text"
                  placeholder="Your last name"
                  value={formData.lastName}
                  onChange={handleInputChange}
                  required
                  className="register-input"
                />
              </label>
            </div>

            <label className="register-field">
              <span className="register-field-label">Email</span>
              <span className="sr-only">Email</span>
              <input
                name="email"
                type="email"
                placeholder="Enter your email"
                value={formData.email}
                onChange={handleInputChange}
                required
                className="register-input"
              />
            </label>

            <label className="register-field">
              <span className="register-field-label">Password</span>
              <span className="sr-only">Password</span>
              <div className="register-password-wrap">
                <input
                  name="password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Enter your password"
                  value={formData.password}
                  onChange={handleInputChange}
                  required
                  className="register-input register-input--password"
                />
                <button
                  type="button"
                  className="register-password-toggle"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </label>

            {registerError && <div className="register-warning">{registerError}</div>}

            {registerSuccess && <div className="register-success">{registerSuccess}</div>}

            <button type="submit" className="register-btn">
              Register
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
