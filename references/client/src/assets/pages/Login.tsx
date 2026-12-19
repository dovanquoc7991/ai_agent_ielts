import { useState } from "react";
import { useLocation } from "wouter";
import { Eye, EyeOff, Mail, Lock, X } from "lucide-react";
import "../css/Login.css";
import { useAuth } from "../hooks/use-auth";
import { queryClient } from "../lib/queryClient";
import { COMPANY_NAME } from "../Constants";
import Home from "./Home";
import { Link } from "wouter";

const Login = () => {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [warning, setWarning] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [location, setLocation] = useLocation();
  const showHome = location === "/home";

  const { login } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setWarning("");
    try {
      const res = await login(username, password, rememberMe);
      if (res.success) {
        queryClient.invalidateQueries({ queryKey: ["me"] });
        setLocation("/home");
      } else {
        setWarning(res.message || "Username or password is incorrect.");
      }
    } catch (error: any) {
      setWarning(error?.message || "Login failed");
    }
  };

  return (
    <div className="login-bg login-bg--login">
      <header className="login-nav">
      </header>

      <main className={`login-stage ${showHome ? "login-stage--home" : ""}`}>
        {showHome ? (
          <div className="login-public-home">
            <Home />
          </div>
        ) : (
        <div className="login-card login-card--login">
          <div className="login-card-accent" aria-hidden="true" />
          <button
            type="button"
            className="login-close"
            aria-label="Close login"
            onClick={() => setLocation("/")}
          >
            <X size={28} />
          </button>

          <div className="login-card__title">Login</div>

          <form className="login-form login-form--login" onSubmit={handleSubmit}>
            <label className="login-field login-field--stacked">
              <span className="login-field-label">Email</span>
              <span className="sr-only">Email</span>
              <div className="login-input-wrap login-input-wrap--login">
                <input
                  className="login-input login-input--login"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                  placeholder="Enter your email"
                  aria-label="Email"
                  required
                />
                <Mail className="login-input-icon login-input-icon--login login-input-icon--right" size={18} aria-hidden="true" />
              </div>
            </label>

            <label className="login-field login-field--stacked">
              <span className="login-field-label">Password</span>
              <span className="sr-only">Password</span>
              <div className="login-input-wrap login-input-wrap--login">
                <input
                  className="login-input login-input--login"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  placeholder="Enter Your password"

                  required
                />
                <Lock className="login-input-icon login-input-icon--login login-input-icon--right" size={18} aria-hidden="true" />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="login-password-toggle login-password-toggle--login"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </label>

            <div className="login-meta">
              <label className="login-remember">
                <input
                  type="checkbox"
                  id="rememberMe"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                />
                <span>Remember me</span>
              </label>

              <button
                type="button"
                className="login-forgot"
                onClick={() => setLocation("/forgot-password")}
              >
                Forgot password?
              </button>
            </div>

            {warning && <div className="login-warning login-warning--login">{warning}</div>}

            <button className="login-btn login-btn--login" type="submit">
              Log in
            </button>
          </form>
        </div>
        )}
      </main>
    </div>
  );
};

export default Login;
