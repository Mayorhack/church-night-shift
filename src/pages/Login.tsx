import { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { Moon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";

export default function Login() {
  const { signedIn } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (signedIn) return <Navigate to="/" replace />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setSubmitting(false);
    if (error) setError(error.message);
  };

  return (
    <div className="flex min-h-dvh flex-col bg-night">
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-end px-6 pb-8 pt-16 text-white sm:flex-none">
        <Moon className="h-10 w-10 fill-dawn text-dawn" aria-hidden />
        <h1 className="mt-4 text-4xl font-black">Night Shift</h1>
        <p className="mt-2 text-white/80">The crew schedule for overnight and morning services.</p>
      </div>
      <div className="rounded-t-3xl bg-background px-6 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-8 sm:mx-auto sm:w-full sm:max-w-sm sm:rounded-3xl">
        <form onSubmit={submit} className="mx-auto max-w-sm space-y-4">
          {error && (
            <p role="alert" className="rounded-xl bg-destructive px-4 py-3 text-sm font-semibold text-destructive-foreground">
              {error}
            </p>
          )}
          <label className="block space-y-2 text-sm font-bold">
            Email
            <Input type="email" className="h-12 rounded-xl bg-card" value={email} required
              autoComplete="email" onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="block space-y-2 text-sm font-bold">
            Password
            <Input type="password" className="h-12 rounded-xl bg-card" value={password} required
              autoComplete="current-password" onChange={(e) => setPassword(e.target.value)} />
          </label>
          <Button type="submit" className="h-12 w-full" disabled={submitting}>
            {submitting ? "Signing in…" : "Sign in as admin"}
          </Button>
          <Button asChild variant="outline" className="h-12 w-full">
            <Link to="/public/my-shifts">I'm on the crew, show my shifts</Link>
          </Button>
        </form>
      </div>
    </div>
  );
}
