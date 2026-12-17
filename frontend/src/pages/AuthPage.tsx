import {
  Eye,
  EyeOff,
  HeartHandshake,
  KeyRound,
  Package,
  Truck,
  Users,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { requestPasswordReset } from "../api/authApi";
import { extractApiErrorMessage } from "../api/client";
import { Navbar } from "../components/layout/Navbar";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Input } from "../components/ui/Input";
import { Modal } from "../components/ui/Modal";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import type { UserRole } from "../types";

type AuthMode = "login" | "register";

const ROLE_OPTIONS: Array<{
  value: UserRole;
  label: string;
  description: string;
  icon: typeof Package;
}> = [
  {
    value: "donor",
    label: "Donor",
    description: "Post surplus food, clothes, or essentials",
    icon: Package,
  },
  {
    value: "receiver",
    label: "Receiver",
    description: "Find & request nearby community donations",
    icon: Users,
  },
  {
    value: "volunteer",
    label: "Volunteer",
    description: "Coordinate pickups and last-mile delivery",
    icon: Truck,
  },
];

export function AuthPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialMode: AuthMode =
    searchParams.get("mode") === "register" ? "register" : "login";
  const initialRole = (searchParams.get("role") as UserRole) || "donor";

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [role, setRole] = useState<UserRole>(
    ["donor", "receiver", "volunteer"].includes(initialRole)
      ? initialRole
      : "donor"
  );
  const [name, setName] = useState("");
  const [organization, setOrganization] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetLoading, setResetLoading] = useState(false);

  const { login, register } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    const paramMode = searchParams.get("mode");
    if (paramMode === "login" || paramMode === "register") {
      setMode(paramMode);
    }
  }, [searchParams]);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrors({});
    setSearchParams({ mode: nextMode });
  };

  const redirectForRole = (userRole: UserRole) => {
    const explicitRedirect = searchParams.get("redirect");
    if (explicitRedirect) {
      navigate(explicitRedirect, { replace: true });
      return;
    }
    if (userRole === "receiver") navigate("/receiver", { replace: true });
    else if (userRole === "volunteer") navigate("/volunteer", { replace: true });
    else if (userRole === "admin") navigate("/admin", { replace: true });
    else navigate("/donor", { replace: true });
  };

  const validate = (): boolean => {
    const nextErrors: Record<string, string> = {};
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (mode === "register" && name.trim().length < 2) {
      nextErrors.name = "Please enter your full name (at least 2 characters).";
    }
    if (!emailRegex.test(email.trim())) {
      nextErrors.email = "Please enter a valid email address.";
    }
    if (password.length < 6) {
      nextErrors.password = "Password must be at least 6 characters.";
    }
    if (mode === "register" && password !== confirmPassword) {
      nextErrors.confirmPassword = "Passwords do not match.";
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    setSubmitting(true);
    try {
      const authenticatedUser =
        mode === "login"
          ? await login({ email: email.trim(), password })
          : await register({
              name: name.trim(),
              email: email.trim(),
              password,
              role,
              organization: organization.trim() || undefined,
              phone: phone.trim() || undefined,
              address: address.trim() || undefined,
            });

      toast.success(
        mode === "login" ? "Welcome back!" : "Account created",
        `Signed in as ${authenticatedUser.name} (${authenticatedUser.role}).`
      );
      redirectForRole(authenticatedUser.role);
    } catch (err) {
      const msg = extractApiErrorMessage(err, "Authentication failed.");
      toast.error("Authentication Error", msg);
      setErrors({ form: msg });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async (demoRole: UserRole) => {
    const demoEmail = `${demoRole}@reach.org`;
    setSubmitting(true);
    try {
      const user = await login({ email: demoEmail, password: "password123" });
      toast.info("Demo Session Started", `Signed in as ${user.name}.`);
      redirectForRole(user.role);
    } catch (err) {
      toast.error("Demo Login Failed", extractApiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(resetEmail.trim())) {
      toast.error("Invalid Email", "Enter a valid email address.");
      return;
    }
    setResetLoading(true);
    try {
      const res = await requestPasswordReset(resetEmail.trim());
      toast.success("Reset Request Sent", res.message);
      setForgotOpen(false);
      setResetEmail("");
    } catch (err) {
      toast.error("Request Failed", extractApiErrorMessage(err));
    } finally {
      setResetLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar />

      <div className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-xl space-y-6">
          <div className="text-center">
            <span className="inline-flex h-12 w-12 rounded-2xl bg-emerald-600 text-white items-center justify-center shadow-xs">
              <HeartHandshake className="h-6 w-6" />
            </span>
            <h1 className="mt-4 text-2xl sm:text-3xl font-bold text-slate-900">
              {mode === "login"
                ? "Sign in to REACH"
                : "Create your REACH account"}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Surplus to support, one connection at a time.
            </p>
          </div>

          <Card padding="lg">
            {/* Mode Tabs */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 mb-6">
              <button
                type="button"
                onClick={() => switchMode("login")}
                className={`py-2 text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
                  mode === "login"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Log In
              </button>
              <button
                type="button"
                onClick={() => switchMode("register")}
                className={`py-2 text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
                  mode === "register"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Register
              </button>
            </div>

            {errors.form && (
              <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                {errors.form}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {mode === "register" && (
                <>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      Select Your Role <span className="text-rose-500">*</span>
                    </label>
                    <div className="grid sm:grid-cols-3 gap-2.5">
                      {ROLE_OPTIONS.map((option) => {
                        const Icon = option.icon;
                        const active = role === option.value;
                        return (
                          <button
                            key={option.value}
                            type="button"
                            onClick={() => setRole(option.value)}
                            className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                              active
                                ? "border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-500/20"
                                : "border-slate-200 hover:border-slate-300 bg-white"
                            }`}
                          >
                            <Icon
                              className={`h-4 w-4 mb-1.5 ${
                                active ? "text-emerald-600" : "text-slate-400"
                              }`}
                            />
                            <p className="text-sm font-semibold text-slate-900">
                              {option.label}
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                              {option.description}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <Input
                      label="Full Name"
                      name="name"
                      required
                      placeholder="Aarav Mehta"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      error={errors.name}
                    />
                    <Input
                      label="Organization (Optional)"
                      name="organization"
                      placeholder="GreenPlate / Hope Shelter"
                      value={organization}
                      onChange={(e) => setOrganization(e.target.value)}
                    />
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <Input
                      label="Phone (Optional)"
                      name="phone"
                      placeholder="+91 98765 43210"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                    />
                    <Input
                      label="Neighborhood / Address"
                      name="address"
                      placeholder="Indiranagar, Bengaluru"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                    />
                  </div>
                </>
              )}

              <Input
                label="Email Address"
                name="email"
                type="email"
                required
                placeholder="you@example.org"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                error={errors.email}
              />

              <Input
                label="Password"
                name="password"
                type={showPassword ? "text" : "password"}
                required
                placeholder="Minimum 6 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                error={errors.password}
                rightAdornment={
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                }
              />

              {mode === "register" && (
                <Input
                  label="Confirm Password"
                  name="confirmPassword"
                  type={showPassword ? "text" : "password"}
                  required
                  placeholder="Re-enter password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  error={errors.confirmPassword}
                />
              )}

              {mode === "login" && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setResetEmail(email);
                      setForgotOpen(true);
                    }}
                    className="text-xs font-medium text-emerald-700 hover:text-emerald-800 cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
              )}

              <Button
                type="submit"
                size="lg"
                loading={submitting}
                className="w-full"
              >
                {mode === "login" ? "Sign In" : "Create Account"}
              </Button>
            </form>

            {/* Quick Demo Access */}
            <div className="mt-6 pt-5 border-t border-slate-200">
              <p className="text-xs font-medium text-slate-500 text-center mb-3">
                Quick Demo Access (temporary local fallback when auth API is pending)
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleDemoLogin("donor")}
                >
                  Demo Donor
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleDemoLogin("receiver")}
                >
                  Demo Receiver
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleDemoLogin("volunteer")}
                >
                  Demo Volunteer
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleDemoLogin("admin")}
                >
                  Demo Admin
                </Button>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Forgot Password Modal */}
      <Modal
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        title="Reset your password"
        subtitle="Enter your registered email address and we will send recovery instructions."
      >
        <form onSubmit={handleForgotPassword} className="space-y-4">
          <Input
            label="Registered Email"
            type="email"
            required
            placeholder="you@example.org"
            value={resetEmail}
            onChange={(e) => setResetEmail(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setForgotOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              loading={resetLoading}
              icon={<KeyRound className="h-4 w-4" />}
            >
              Send Reset Link
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
