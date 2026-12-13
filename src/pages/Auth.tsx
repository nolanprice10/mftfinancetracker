import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { Wallet } from "lucide-react";
import { SEO } from "@/components/SEO";
import { RECOVERY_FLAG, SITE_URL } from "@/lib/site";
import { OAUTH_PROVIDERS, enabledProviders, oauthErrorFromUrl, type OAuthProviderId } from "@/lib/oauth";

const buildAppRedirectUrl = (path: string) => {
  const basePath = import.meta.env.BASE_URL || "/";
  const normalizedBasePath = basePath.endsWith("/") ? basePath : `${basePath}/`;
  const normalizedPath = path.replace(/^\/+/, "");

  // Emails and OAuth always return to the real domain, not whichever host sent them.
  const origin = import.meta.env.DEV ? window.location.origin : SITE_URL;
  return new URL(`${normalizedBasePath}${normalizedPath}`, origin).toString();
};

const Auth = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [loading, setLoading] = useState(false);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [referralCode, setReferralCode] = useState<string | null>(null);

  const [recoveringPassword, setRecoveringPassword] = useState(
    () => typeof window !== "undefined" && sessionStorage.getItem(RECOVERY_FLAG) === "1",
  );
  const [newPassword, setNewPassword] = useState("");
  const [oauthProviders, setOauthProviders] = useState<(typeof OAUTH_PROVIDERS)[number][]>([]);
  const [oauthLoading, setOauthLoading] = useState<OAuthProviderId | null>(null);

  useEffect(() => {
    const oauthError = oauthErrorFromUrl(window.location.search, window.location.hash);
    if (oauthError) {
      toast.error(`Sign-in didn't finish: ${oauthError}`);
      window.history.replaceState(null, "", window.location.pathname);
    }

    // Only show buttons for providers switched on in Supabase, so none leads to an error page.
    const url = import.meta.env.VITE_SUPABASE_URL;
    const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) return;
    fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } })
      .then((res) => (res.ok ? res.json() : null))
      .then((settings) => setOauthProviders(enabledProviders(settings)))
      .catch(() => setOauthProviders([]));
  }, []);

  const handleOAuth = async (provider: OAuthProviderId) => {
    setOauthLoading(provider);
    // Back to /auth (not /dashboard) so a cancelled or failed login can show its error here.
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: buildAppRedirectUrl("auth") },
    });
    if (error) {
      toast.error(error.message || "Could not start sign-in");
      setOauthLoading(null);
    }
    // On success the browser leaves for the provider; the ?ref= code stays in localStorage
    // and is claimed on the dashboard (claimPendingReferral).
  };

  useEffect(() => {
    // Check for referral code in URL
    const refCode = searchParams.get('ref');
    if (refCode) {
      setReferralCode(refCode);
      // Store in localStorage to persist if user refreshes
      localStorage.setItem('referralCode', refCode);
    } else {
      // Check localStorage for previously stored referral code
      const storedRef = localStorage.getItem('referralCode');
      if (storedRef) {
        setReferralCode(storedRef);
      }
    }

    // A password-reset link signs the user in; keep them here until they set a new password.
    const isRecoveryLink = () => sessionStorage.getItem(RECOVERY_FLAG) === "1";
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (event === "PASSWORD_RECOVERY") {
          setRecoveringPassword(true);
          return;
        }
        if (session && !isRecoveryLink()) {
          navigate("/dashboard");
        }
      }
    );

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session && !isRecoveryLink()) {
        navigate("/dashboard");
      }
    });

    return () => subscription.unsubscribe();
  }, [navigate, searchParams]);

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setLoading(true);

    try {
      const fullName = `${firstName.trim()} ${lastName.trim()}`;
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: referralCode ? { name: fullName, referral_code: referralCode } : { name: fullName },
          emailRedirectTo: buildAppRedirectUrl("dashboard"),
        },
      });

      if (error) throw error;
      
      if (data.user) {
        if (!data.session) {
          // Email confirmation is on: the referral is claimed after the user confirms and lands on the dashboard.
          toast.success("Check your email to confirm your account, then sign in.");
          return;
        }
        toast.success("Welcome! Your account has been created.");
        
        // Track signup
        if (typeof window !== 'undefined' && (window as any).gtag) {
          (window as any).gtag('event', 'sign_up', {
            method: 'email',
            has_referral: !!referralCode
          });
        }
        
        navigate("/dashboard");
      }
    } catch (error: any) {
      toast.error(error.message || "Failed to sign up");
    } finally {
      setLoading(false);
    }
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setLoading(true);

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) throw error;
      toast.success("Welcome back!");
      
      // Track login
      if (typeof window !== 'undefined' && (window as any).gtag) {
        (window as any).gtag('event', 'login', {
          method: 'email'
        });
      }
      
      navigate("/dashboard");
    } catch (error: any) {
      toast.error(error.message || "Failed to sign in");
    } finally {
      setLoading(false);
    }
  };

  const handleSetNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error("Use at least 8 characters.");
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      toast.success("Password updated.");
      sessionStorage.removeItem(RECOVERY_FLAG);
      setRecoveringPassword(false);
      setNewPassword("");
      window.history.replaceState(null, "", window.location.pathname);
      navigate("/dashboard");
    } catch (error: any) {
      toast.error(error.message || "Could not update password. Request a new reset link.");
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setLoading(true);

    try {
      const normalizedEmail = email.trim().toLowerCase();
      if (!normalizedEmail) {
        throw new Error("Please enter your email address");
      }

      const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
        redirectTo: buildAppRedirectUrl("auth"),
      });

      if (error) throw error;
      toast.success("If an account exists for this email, a reset link has been sent.");
      setShowForgotPassword(false);
    } catch (error: any) {
      toast.error(error.message || "Failed to send reset email");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center relative overflow-hidden p-4 md:p-8">
      <SEO 
        title="Sign In / Sign Up"
        description="Create your free account or sign in to access your MyFinanceTracker dashboard. Track accounts, goals and the chance you reach each goal."
        canonicalUrl="/auth"
      />
      <div className="absolute inset-0 bg-background"></div>
      
      <div className="w-full max-w-md space-y-8 relative z-10">
        {/* Referral Badge */}
        {referralCode && (
          <div className="bg-primary text-primary-foreground px-4 py-3 rounded-lg text-center">
            <p className="text-sm font-medium">
              A friend invited you. Signing up unlocks a reward for them.
            </p>
          </div>
        )}
        
        {/* Auth Card */}
        <Card className="w-full shadow-elegant border-border">
          <CardHeader className="space-y-1 text-center">
            <div className="flex justify-center mb-4">
              <div className="p-3 bg-primary rounded-xl">
                <Wallet className="h-8 w-8 text-primary-foreground" />
              </div>
            </div>
            <h1 className="text-2xl font-semibold text-foreground">
              {recoveringPassword ? "Set a new password" : "MyFinanceTracker"}
            </h1>
            <CardDescription className="text-base">
              Track your accounts and goals, and see the chance you reach each goal by its date.
            </CardDescription>
          </CardHeader>
          <CardContent>
          {recoveringPassword ? (
            <form onSubmit={handleSetNewPassword} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="new-password">New password</Label>
                <Input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? "Saving..." : "Set new password"}
              </Button>
            </form>
          ) : (
          <Tabs defaultValue="signin" className="w-full">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="signin">Sign In</TabsTrigger>
              <TabsTrigger value="signup">Sign Up</TabsTrigger>
            </TabsList>
            
            <TabsContent value="signin" className="space-y-4">
              {!showForgotPassword ? (
                <form onSubmit={handleSignIn} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="email-signin">Email</Label>
                    <Input
                      id="email-signin"
                      type="email"
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="password-signin">Password</Label>
                    <Input
                      id="password-signin"
                      type="password"
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                    />
                  </div>
                  <Button type="submit" className="w-full" disabled={loading}>
                    {loading ? "Signing in..." : "Sign In"}
                  </Button>
                  <Button
                    type="button"
                    variant="link"
                    className="w-full text-sm"
                    onClick={() => setShowForgotPassword(true)}
                  >
                    Forgot password?
                  </Button>
                </form>
              ) : (
                <form onSubmit={handleForgotPassword} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="email-reset">Email</Label>
                    <Input
                      id="email-reset"
                      type="email"
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                  <Button type="submit" className="w-full" disabled={loading}>
                    {loading ? "Sending..." : "Send Reset Link"}
                  </Button>
                  <Button
                    type="button"
                    variant="link"
                    className="w-full text-sm"
                    onClick={() => setShowForgotPassword(false)}
                  >
                    Back to sign in
                  </Button>
                </form>
              )}
            </TabsContent>
            
            <TabsContent value="signup" className="space-y-4">
              <form onSubmit={handleSignUp} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="firstName">First Name</Label>
                    <Input
                      id="firstName"
                      type="text"
                      placeholder="John"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="lastName">Last Name</Label>
                    <Input
                      id="lastName"
                      type="text"
                      placeholder="Doe"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      required
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email-signup">Email</Label>
                  <Input
                    id="email-signup"
                    type="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="password-signup">Password</Label>
                  <Input
                    id="password-signup"
                    type="password"
                    placeholder="Choose a secure password (min 8 characters)"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={8}
                  />
                </div>
                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? "Creating account..." : "Sign Up"}
                </Button>
              </form>
            </TabsContent>
          </Tabs>
          )}
          {!recoveringPassword && oauthProviders.length > 0 && (
            <div className="mt-6 space-y-3">
              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                <span className="h-px flex-1 bg-border" />
                or continue with
                <span className="h-px flex-1 bg-border" />
              </div>
              {oauthProviders.map((p) => (
                <Button
                  key={p.id}
                  type="button"
                  variant="outline"
                  className="w-full"
                  disabled={oauthLoading !== null}
                  onClick={() => handleOAuth(p.id)}
                >
                  {oauthLoading === p.id ? `Opening ${p.label}…` : `Continue with ${p.label}`}
                </Button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      </div>
    </div>
  );
};

export default Auth;
