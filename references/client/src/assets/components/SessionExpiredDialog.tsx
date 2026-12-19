import { useEffect, useRef, useState } from "react";
import { AlertCircle, Eye, EyeOff, Loader2, Lock, LogIn, Mail, ShieldAlert } from "lucide-react";
import { useLocation } from "wouter";
import { useAuth } from "@/assets/hooks/use-auth";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/assets/ui/dialog";
import "../css/SessionExpired.css";
import { queryClient } from "@/assets/lib/queryClient";
import type { ApiErrorDetail } from "@/assets/lib/queryClient";

export default function SessionExpiredDialog() {
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<ApiErrorDetail | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [warning, setWarning] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { login } = useAuth();
  const [location, setLocation] = useLocation();
  const currentLocationRef = useRef(location);
  const returnLocationRef = useRef<string | null>(null);

  useEffect(() => {
    currentLocationRef.current = location;
  }, [location]);

  const displayMessage =
    detail?.message && !detail.message.includes("<") && !detail.message.includes(">")
      ? detail.message
      : "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để tiếp tục.";

  useEffect(() => {
    const handleSessionExpired = (event: Event) => {
      const customEvent = event as CustomEvent<ApiErrorDetail>;
      setDetail(customEvent.detail);
      setWarning("");
      setPassword("");
      // Keep the current test URL while the user re-authenticates.
      returnLocationRef.current = currentLocationRef.current;
      setOpen(true);
    };

    window.addEventListener("auth:session-expired", handleSessionExpired);
    return () => window.removeEventListener("auth:session-expired", handleSessionExpired);
  }, []);

  const handleReauthenticate = async (event: React.FormEvent) => {
    event.preventDefault();
    setWarning("");
    setIsSubmitting(true);

    try {
      const result = await login(username, password, rememberMe);
      if (result.success) {
        // Refresh only the authenticated user query. Invalidating every
        // query here refetches all test/result requests and can reset the
        // active test screen.
        void queryClient.invalidateQueries({ queryKey: ["me"] });
        setOpen(false);
        setPassword("");
        if (returnLocationRef.current && returnLocationRef.current !== currentLocationRef.current) {
          setLocation(returnLocationRef.current, { replace: true });
        }
        return;
      }

      setWarning(result.message || "Đăng nhập lại không thành công.");
    } catch (error: any) {
      setWarning(error?.message || "Đăng nhập lại không thành công.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) setOpen(true);
      }}
    >
      <DialogContent
        className="sx-card !z-[2147483647] [&>button]:hidden"
        overlayClassName="sx-overlay !z-[2147483646]"
      >
        <DialogHeader className="sx-head space-y-0 text-center sm:text-center">
          <span className="sx-icon">
            <ShieldAlert className="h-7 w-7" />
          </span>
          <DialogTitle className="sx-title">Session expired</DialogTitle>
          <DialogDescription className="sx-desc">{displayMessage}</DialogDescription>
        </DialogHeader>

        <form className="sx-form" onSubmit={handleReauthenticate}>
          <label className="block">
            <span className="sx-label">Email</span>
            <div className="sx-field">
              <Mail className="sx-lead" />
              <input
                className="sx-input"
                type="email"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                placeholder="you@example.com"
                required
              />
            </div>
          </label>

          <label className="block">
            <span className="sx-label">Password</span>
            <div className="sx-field">
              <Lock className="sx-lead" />
              <input
                className="sx-input"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                placeholder="Enter your password"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="sx-eye"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </label>

          <label className="sx-remember">
            <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} />
            Remember me
          </label>

          {warning ? (
            <div className="sx-warning" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{warning}</span>
            </div>
          ) : null}

          <DialogFooter className="block space-y-0 sm:space-x-0">
            <button type="submit" className="sx-submit" disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
              {isSubmitting ? "Signing in..." : "Confirm and login again"}
            </button>
          </DialogFooter>

          <p className="sx-note">Bạn sẽ quay lại đúng trang đang làm sau khi đăng nhập.</p>
        </form>
      </DialogContent>
    </Dialog>
  );
}
