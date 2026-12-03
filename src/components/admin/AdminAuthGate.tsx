import { useEffect, useState, type ReactNode } from "react";
import { Lock, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { adminLogin, verifyAdminAccess } from "@/lib/admin.functions";

interface AdminAuthGateProps {
  children: (ctx: { email: string; onSignOut: () => Promise<void> }) => ReactNode;
}

type AuthStage = "loading" | "login" | "unauthorized" | "ready";

export function AdminAuthGate({ children }: AdminAuthGateProps) {
  const [stage, setStage] = useState<AuthStage>("loading");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function evaluateSession() {
    setStage("loading");
    setErrorMsg(null);
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      setStage("login");
      return;
    }

    setEmail(user.email ?? "");
    try {
      const adminCheck = await verifyAdminAccess();
      setStage(adminCheck.isAdmin ? "ready" : "unauthorized");
    } catch {
      setErrorMsg("Provjera pristupa nije uspjela. Pokušajte se ponovo prijaviti.");
      setStage("login");
    }
  }

  useEffect(() => {
    void evaluateSession();
  }, []);

  async function handlePasswordLogin(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setErrorMsg("Unesite e-mail i lozinku.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await adminLogin({ data: { email: cleanEmail, password } });
      setPassword("");
      if (!result.ok) {
        setErrorMsg(result.message);
        return;
      }
      const { error } = await supabase.auth.setSession({
        access_token: result.access_token,
        refresh_token: result.refresh_token,
      });
      if (error) {
        setErrorMsg("Prijava nije uspjela. Pokušajte ponovo.");
        return;
      }
      await evaluateSession();
    } catch {
      setErrorMsg("Prijava trenutno nije moguća. Pokušajte kasnije.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    setStage("login");
    toast.info("Odjavljeni ste iz administratorskog panela.");
  }

  if (stage === "loading") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <div className="text-sm text-muted-foreground">Provjera sigurnosne sesije…</div>
      </div>
    );
  }

  if (stage === "unauthorized") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-center shadow-sm">
          <AlertTriangle className="mx-auto h-10 w-10 text-destructive" />
          <h1 className="mt-3 font-display text-lg font-bold text-primary">Pristup odbijen</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Prijavljeni nalog nema administratorska ovlaštenja za Majstori.rs.ba.
          </p>
          <button
            type="button"
            onClick={handleSignOut}
            className="mt-5 w-full rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground"
          >
            Odjavi se
          </button>
        </div>
      </div>
    );
  }

  if (stage === "login") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <form
          onSubmit={handlePasswordLogin}
          className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-sm"
        >
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-base font-bold text-primary">Privatni pristup</h1>
              <p className="text-xs text-muted-foreground">Majstori.rs.ba • Administracija</p>
            </div>
          </div>

          {errorMsg && (
            <div className="mt-4 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {errorMsg}
            </div>
          )}

          <div className="mt-5 space-y-3">
            <div>
              <label className="block text-xs font-semibold text-foreground">E-mail administratora</label>
              <input
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground">Lozinka</label>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="mt-5 w-full rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {submitting ? "Provjera…" : "Prijava"}
          </button>
        </form>
      </div>
    );
  }

  return <>{children({ email, onSignOut: handleSignOut })}</>;
}