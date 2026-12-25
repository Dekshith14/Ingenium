import { useEffect, useState } from "react";
import { useNavigate, useSearchParams, Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { motion } from "framer-motion";
import { Mail, Lock, User, ArrowRight, Eye, EyeOff, KeyRound, ArrowLeft } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { requestPasswordReset } from "@/lib/api";
import { BrandLogo } from "@/components/BrandLogo";
import { ThemeToggle } from "@/components/ThemeToggle";

type AuthMode = "signin" | "forgot" | "reset_token" | "accept_invite";

export default function Auth() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [mode, setMode] = useState<AuthMode>("signin");
  const [forgotMethod, setForgotMethod] = useState<"email_link" | "current_password">("email_link");
  const [resetToken, setResetToken] = useState<string>("");
  const [inviteToken, setInviteToken] = useState<string>("");
  const [email, setEmail] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  const { signIn, acceptInvite, resetPassword } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  useEffect(() => {
    const paramMode = searchParams.get("mode");
    const paramToken = searchParams.get("token");
    const paramEmail = searchParams.get("email");
    if (paramEmail && !email) setEmail(paramEmail);
    if (paramMode === "reset" && paramToken) {
      setResetToken(paramToken);
      setMode("reset_token");
    } else if (paramMode === "accept-invite" && paramToken) {
      setInviteToken(paramToken);
      setMode("accept_invite");
    }
  }, [searchParams, email]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    if (mode === "signin") {
      const { error } = await signIn(email, password);
      if (error) {
        toast({ title: "Sign in failed", description: error.message, variant: "destructive" });
      } else {
        toast({ title: "Welcome back!", description: "Successfully signed in." });
        navigate("/dashboard");
      }
    } else if (mode === "accept_invite") {
      if (password !== confirmPassword) {
        toast({
          title: "Passwords do not match",
          description: "Please make sure your passwords match.",
          variant: "destructive",
        });
        setLoading(false);
        return;
      }
      const { error } = await acceptInvite(inviteToken, fullName, password);
      if (error) {
        toast({ title: "Invitation activation failed", description: error.message, variant: "destructive" });
      } else {
        toast({ title: "Account activated!", description: "Welcome to Ingenium." });
        navigate("/dashboard");
      }
    } else if (mode === "forgot" && forgotMethod === "email_link") {
      try {
        const res = await requestPasswordReset(email);
        toast({
          title: res.email_dispatched ? "Reset link sent" : "Reset instructions",
          description: res.message,
        });
        if (res.email_dispatched) {
          setMode("signin");
        }
      } catch (err: any) {
        toast({
          title: "Reset request failed",
          description: err?.message || "Please try again.",
          variant: "destructive",
        });
      }
    } else if (mode === "forgot" || mode === "reset_token") {
      if (password !== confirmPassword) {
        toast({
          title: "Passwords do not match",
          description: "Please make sure your new passwords match.",
          variant: "destructive",
        });
        setLoading(false);
        return;
      }

      const { error } = await resetPassword(
        email,
        password,
        mode === "forgot" ? currentPassword : undefined,
        mode === "reset_token" ? resetToken : undefined
      );
      if (error) {
        toast({ title: "Reset failed", description: error.message, variant: "destructive" });
      } else {
        toast({
          title: "Password updated successfully!",
          description: "You can now sign in with your new password.",
        });
        setMode("signin");
        setResetToken("");
        setSearchParams({});
        setCurrentPassword("");
        setPassword("");
        setConfirmPassword("");
      }
    }
    setLoading(false);
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4 relative">
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="relative w-full max-w-md z-10"
      >
        {/* Back to Home Link & Theme Toggle */}
        <div className="mb-4 flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center text-xs font-medium text-muted-foreground hover:text-foreground transition-colors gap-1.5"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Home
          </Link>
          <ThemeToggle />
        </div>

        <div className="rounded-xl border border-border/60 p-7 shadow-xs bg-card">
          {/* Logo Header */}
          <div className="flex items-center justify-center mb-5">
            <BrandLogo size="lg" showTagline className="items-center" />
          </div>

          {/* Heading */}
          <h2 className="text-xl font-semibold text-center text-foreground mb-1">
            {mode === "signin" && "Recruiter Sign In"}
            {mode === "accept_invite" && "Accept Team Invitation"}
            {mode === "forgot" && "Reset Password"}
            {mode === "reset_token" && "Set New Password"}
          </h2>
          <p className="text-xs text-muted-foreground text-center mb-6">
            {mode === "signin" && "Sign in to access your candidate operations console"}
            {mode === "accept_invite" && "Set your name and password to activate your portal account"}
            {mode === "forgot" &&
              (forgotMethod === "email_link"
                ? "Request a secure reset link via email"
                : "Verify your current password to set a new one")}
            {mode === "reset_token" && "Choose a strong new password for your account"}
          </p>

          {mode === "forgot" && (
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-secondary/70 border border-border/50 mb-4 text-xs">
              <button
                type="button"
                onClick={() => setForgotMethod("email_link")}
                className={`py-1.5 rounded-md font-medium transition-colors ${
                  forgotMethod === "email_link" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground"
                }`}
              >
                Email Reset Link
              </button>
              <button
                type="button"
                onClick={() => setForgotMethod("current_password")}
                className={`py-1.5 rounded-md font-medium transition-colors ${
                  forgotMethod === "current_password" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground"
                }`}
              >
                Current Password
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Full Name for Team Invitation Onboarding */}
            {mode === "accept_invite" && (
              <div className="relative">
                <User className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="Full name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                  className="w-full h-11 rounded-lg bg-secondary/80 border border-border/60 pl-10 pr-4 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all"
                />
              </div>
            )}

            {/* Email Address */}
            <div className="relative">
              <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <input
                type="email"
                placeholder="Email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                readOnly={mode === "accept_invite" && Boolean(email)}
                required
                className="w-full h-11 rounded-lg bg-secondary/80 border border-border/60 pl-10 pr-4 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all read-only:opacity-80"
              />
            </div>

            {/* Current password (when verifying via current password) */}
            {mode === "forgot" && forgotMethod === "current_password" && (
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <input
                  type="password"
                  placeholder="Current password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                  className="w-full h-11 rounded-lg bg-secondary/80 border border-border/60 pl-10 pr-4 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all"
                />
              </div>
            )}

            {/* Password input with unmask eye icon */}
            {(mode !== "forgot" || forgotMethod === "current_password") && (
            <div className="space-y-1">
              <div className="relative">
                {mode === "forgot" || mode === "reset_token" || mode === "accept_invite" ? (
                  <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                ) : (
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                )}
                <input
                  type={showPassword ? "text" : "password"}
                  placeholder={
                    mode === "accept_invite"
                      ? "Create password"
                      : mode === "forgot" || mode === "reset_token"
                      ? "New password"
                      : "Password"
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={6}
                  className="w-full h-11 rounded-lg bg-secondary/80 border border-border/60 pl-10 pr-11 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all"
                />
                <button
                  type="button"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-1 transition-colors rounded focus:outline-none focus:ring-1 focus:ring-primary/50"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4 text-primary" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>

              {/* Forgot password trigger link on Sign In screen */}
              {mode === "signin" && (
                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMode("forgot");
                      setPassword("");
                    }}
                    className="text-xs text-primary/90 hover:text-primary hover:underline transition-colors font-medium"
                  >
                    Forgot password?
                  </button>
                </div>
              )}
            </div>
            )}

            {/* Confirm Password (for password change, token reset, or invite activation) */}
            {((mode === "forgot" && forgotMethod === "current_password") ||
              mode === "reset_token" ||
              mode === "accept_invite") && (
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <input
                  type={showConfirmPassword ? "text" : "password"}
                  placeholder="Confirm new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  minLength={6}
                  className="w-full h-11 rounded-lg bg-secondary/80 border border-border/60 pl-10 pr-11 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all"
                />
                <button
                  type="button"
                  aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-1 transition-colors rounded focus:outline-none focus:ring-1 focus:ring-primary/50"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="h-4 w-4 text-primary" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            )}

            {/* Submit Button */}
            <Button type="submit" variant="hero" className="w-full h-11 font-semibold text-sm shadow-md" disabled={loading}>
              {loading
                ? "Please wait..."
                : mode === "signin"
                ? "Sign In"
                : mode === "accept_invite"
                ? "Activate Account"
                : mode === "forgot" && forgotMethod === "email_link"
                ? "Send Reset Link"
                : "Reset Password"}
              <ArrowRight className="h-4 w-4 ml-1.5" />
            </Button>
          </form>

          {/* Bottom Switch Links */}
          <div className="mt-6 pt-5 border-t border-border/30 text-center space-y-2">
            {mode === "forgot" || mode === "reset_token" || mode === "accept_invite" ? (
              <button
                type="button"
                onClick={() => {
                  setMode("signin");
                  setResetToken("");
                  setInviteToken("");
                  setSearchParams({});
                  setPassword("");
                  setConfirmPassword("");
                }}
                className="text-xs text-muted-foreground hover:text-foreground flex items-center justify-center gap-1.5 mx-auto transition-colors"
              >
                <ArrowLeft className="h-3 w-3" /> Back to Sign In
              </button>
            ) : (
              <p className="text-xs text-muted-foreground">
                Invite-only workspace — contact your portal admin for access.
              </p>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
