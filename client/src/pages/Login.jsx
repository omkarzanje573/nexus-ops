import { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import OpsBackdrop from "../components/OpsBackdrop";
import { saveSession } from "../services/api";
import { dashboardPathForRole } from "../utils/dashboardRoutes";

const Login = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [formData, setFormData] = useState({
    email: location.state?.registeredEmail || "",
    password: "",
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [pendingMemberships, setPendingMemberships] = useState(null);

  const finishSignIn = (membership) => {
    saveSession(membership);
    const returnTo = typeof location.state?.returnTo === 'string' && location.state.returnTo.startsWith('/accept-invitation')
      ? location.state.returnTo
      : null;
    navigate(returnTo || (membership ? dashboardPathForRole(membership.role) : "/create-org"), { replace: true });
  };

  const handleChange = (e) => {
    setFormData((prev) => ({
      ...prev,
      [e.target.name]: e.target.value,
    }));
    if (error) setError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.email.trim() || !formData.password.trim()) {
      setError("Please enter both email and password.");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${import.meta.env.VITE_API_URL || "http://localhost:5000/api"}/auth/login`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error?.message || data.message || "Invalid credentials");
      }

      const memberships = data.data.memberships || [];
      if (memberships.length > 1) {
        setPendingMemberships(memberships);
        return;
      }
      finishSignIn(memberships[0] || null);
    } catch (err) {
      setError(err.message || "Login failed. Check your server or credentials.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <OpsBackdrop>
      <div className="w-full max-w-md rounded-2xl border border-slate-700/60 bg-slate-900/75 p-8 shadow-[0_0_50px_rgba(14,165,233,0.18)] backdrop-blur-xl">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-3 inline-flex items-center gap-2 rounded-full border border-sky-400/30 bg-sky-500/10 px-3.5 py-1 text-xs font-semibold tracking-widest text-sky-300">
            <span className="h-2 w-2 rounded-full bg-sky-400 animate-pulse" />
            STEP 02 · COMMAND LOGIN
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-white">
            NEXUS <span className="text-sky-400">OPS</span>
          </h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Authenticate to launch your executive dashboard
          </p>
        </div>

        {error && (
          <div className="mb-5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">
            {error}
          </div>
        )}

        {pendingMemberships ? <section aria-label="Choose workspace" className="space-y-3">
          <p className="text-sm text-slate-300">This account has access to more than one workspace. Choose which workspace to open.</p>
          {pendingMemberships.map((membership) => <button key={membership._id} type="button" onClick={() => finishSignIn(membership)} className="w-full rounded-xl border border-slate-700 bg-slate-950/60 p-4 text-left transition hover:border-sky-400 hover:bg-sky-500/10">
            <span className="block text-sm font-semibold text-white">{membership.organization?.name || 'Workspace'}</span>
            <span className="mt-1 block text-xs capitalize text-slate-400">{membership.role} · {membership.organization?.industry?.replaceAll('-', ' ') || 'Operations workspace'}</span>
          </button>)}
          <button type="button" onClick={() => { setPendingMemberships(null); setFormData((current) => ({ ...current, password: '' })); }} className="w-full py-2 text-xs text-slate-400 hover:text-white">Sign in with a different account</button>
        </section> : <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-slate-300">
              Work Email
            </label>
            <input
              type="email"
              name="email"
              value={formData.email}
              onChange={handleChange}
              placeholder="executive@nexusops.io"
              className="w-full rounded-xl border border-slate-700/80 bg-slate-950/70 px-4 py-3 text-sm text-slate-100 placeholder-slate-500 outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-slate-300">
              Password
            </label>
            <input
              type="password"
              name="password"
              value={formData.password}
              onChange={handleChange}
              placeholder="••••••••"
              className="w-full rounded-xl border border-slate-700/80 bg-slate-950/70 px-4 py-3 text-sm text-slate-100 placeholder-slate-500 outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 py-3 text-sm font-semibold text-white shadow-[0_0_25px_rgba(14,165,233,0.4)] transition hover:from-sky-400 hover:to-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Signing in..." : "Sign In to Dashboard"}
          </button>
        </form>}

        <p className="mt-6 text-center text-sm text-slate-400">
          Need to register first?{" "}
          <Link
            to="/register"
            state={location.state}
            className="font-semibold text-sky-400 transition hover:text-sky-300"
          >
            Create Account
          </Link>
        </p>
        <p className="mt-3 text-center text-xs text-slate-500">
          <Link to="/forgot-password" className="text-sky-400 hover:text-sky-300">Forgot password?</Link>
          {error.toLowerCase().includes('verify your email') && <> · <Link to="/verify-email" state={{ email: formData.email }} className="text-sky-400 hover:text-sky-300">Resend verification</Link></>}
        </p>
      </div>
    </OpsBackdrop>
  );
};

export default Login;
