import { useState, useEffect, useRef, createContext, useContext, ReactNode } from "react";
import { api } from "@/assets/lib/api";
import { apiRequest, getFriendlyApiErrorMessage, queryClient, TOKEN_KEY } from "@/assets/lib/queryClient"
import { ResponseStatus } from "@/assets/types/exception-type"

interface AuthContextType {
  isAuthenticated: boolean;
  login: (email: string, password: string, rememberMe: boolean | true) => Promise<ResponseStatus>;
  logout: (token: string | null) => Promise<ResponseStatus>;
  clearSession: () => void;
  register: (firstName: string, lastName: string, email: string, password: string) => Promise<ResponseStatus>;
  changePassword: (oldPassword: string, newPassword: string) => Promise<ResponseStatus>;
}

export const getCsrfCookie = async () => {
  await fetch('/sanctum/csrf-cookie', { credentials: 'include' });
};

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [isAuthenticated, setIsLoggedIn] = useState(() => {
    return Boolean(sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY));
  });
  const [sessionExpired, setSessionExpired] = useState(false);
  const sessionExpiredRef = useRef(false);
  const validationInFlightRef = useRef<Promise<void> | null>(null);
  const lastValidationAtRef = useRef(0);

  const clearSession = () => {
    void queryClient.cancelQueries();
    sessionStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
    queryClient.clear();
    setIsLoggedIn(false);
    setSessionExpired(false);
  };

  useEffect(() => {
    const validateSession = async () => {
      const token = sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY);
      if (!token || sessionExpiredRef.current) {
        setIsLoggedIn(false);
        return;
      }

      // Focus and visibility events can fire together. Reuse the same
      // request and avoid validating repeatedly within a short interval.
      const now = Date.now();
      if (validationInFlightRef.current) return validationInFlightRef.current;
      if (now - lastValidationAtRef.current < 5000) return;
      lastValidationAtRef.current = now;

      const validation = (async () => {
        try {
        await apiRequest("GET", api.me(), undefined, token);
        setIsLoggedIn(true);
        } catch (error: any) {
          if (error?.status === 401) {
            sessionExpiredRef.current = true;
            setSessionExpired(true);
            setIsLoggedIn(true);
          }
        } finally {
          validationInFlightRef.current = null;
        }
      })();
      validationInFlightRef.current = validation;
      return validation;
    };

    const handleFocus = () => {
      void validateSession();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void validateSession();
      }
    };

    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  const login = async (email: string, password: string, rememberMe: boolean | true): Promise<ResponseStatus> => {
    const wasAuthenticated = isAuthenticated;
    try {
      const loginInfo = { email: email.trim(), password };
      await getCsrfCookie();
      const data = await api.login(loginInfo);
      if (data && data.token) {
        if (rememberMe) {
          sessionStorage.removeItem(TOKEN_KEY);
          localStorage.setItem(TOKEN_KEY, data.token);
        } else {
          localStorage.removeItem(TOKEN_KEY);
          sessionStorage.setItem(TOKEN_KEY, data.token);
        }
        setIsLoggedIn(true);
        sessionExpiredRef.current = false;
        setSessionExpired(false);
        return {
          success: true,
          message: "Login successful."
        };
      } else {
        if (!wasAuthenticated) setIsLoggedIn(false);
        return {
          success: false,
          message: data?.message || "Invalid login credentials."
        };
      }
    } catch (error: any) {
      // A failed re-authentication must not unmount the active test page.
      // Keep the current authenticated UI mounted and show the error in the
      // dialog; only a first-time login should switch to the public app.
      if (!wasAuthenticated) setIsLoggedIn(false);
      const errMsg = getFriendlyApiErrorMessage(error, "Can't sign in right now. Please check your internet connection and try again.");
      return {
        success: false,
        message: errMsg
      };
    }
  };

  const logout = async (token: string | null): Promise<ResponseStatus> => {
    if (!token) {
      clearSession();
      return {
        success: false,
        message: 'Token does not found.'
      };
    }
    try {
      await api.logout(token);
      clearSession();
      return {
        success: true,
        message: "Logout successful."
      };
    } catch (error: any) {
      clearSession();
      const errMsg = getFriendlyApiErrorMessage(error, "Can't log out right now. Please try again.");
      return {
        success: false,
        message: errMsg
      };
    }
  };

  const register = async (firstName: string, lastName: string, email: string, password: string): Promise<ResponseStatus> => {
    try {
      await getCsrfCookie();
      const registerInfo = { firstName, lastName, email, password };
      const data = await api.register(registerInfo);
      if (data && (data.success || data.token)) {
        return {
          success: true,
          message: "Register successful."
        };
      } else {
        // Show backend error message if available
        return {
          success: false,
          message: data?.message || 'Register failed.'
        };
      }
    } catch (error: any) {
      // Show backend error message if available
      const errMsg = getFriendlyApiErrorMessage(error, "Can't create your account right now. Please check your connection and try again.");
      return {
        success: false,
        message: errMsg
      };
    }
  };

  const changePassword = async (
  oldPassword: string,
  newPassword: string
): Promise<ResponseStatus> => {
  try {
    await getCsrfCookie();
    const data = await api.changePassword({oldPassword, newPassword });
    if (data && data.success) {
      return {
        success: true,
        message: "Password changed successfully."
      };
    } else {
      return {
        success: false,
        message: data?.message || "Change password failed."
      };
    }
  } catch (error: any) {
    const errMsg = getFriendlyApiErrorMessage(error, "Can't change your password right now. Please try again.");
    return {
      success: false,
      message: errMsg
    };
  }
};

  return (
    <AuthContext.Provider value={{ isAuthenticated, login, logout, clearSession, register, changePassword }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
