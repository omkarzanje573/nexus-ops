import { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import OpsBackdrop from "../components/OpsBackdrop";

const Register = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    setFormData((prev) => ({
      ...prev,
      [e.target.name]: e.target.value,
    }));
    if (error) setError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.email.trim() || !formData.password.trim()) {
      setError("All fields are required.");
      return;
    }
    if (formData.password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${import.meta.env.VITE_API_URL || "http://localhost:5000/api"}/auth/register`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error?.message || data.message || "Registration failed");
      }

      localStorage.setItem(
        "nexus_onboarding",
        JSON.stringify({
          operatorName: formData.name,
          email: formData.email,
          emailVerified: false,
        })
      );

      if (location.state?.returnTo) localStorage.setItem('nexus_after_verification', location.state.returnTo);
      navigate('/verify-email', { state: { email: formData.email } });
    } catch (err) {
      setError(err.message || "Registration failed. Check your connection.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <OpsBackdrop>
      <div className="w-full max-w-md rounded-2xl border border-slate-700/60 bg-slate-900/75 p-8 shadow-[0_0_50px_rgba(14,165,233,0.18)] backdrop-blur-xl">
        <div className="mb-7 text-center">
          <div className="mx-auto mb-3 inline-flex items-center gap-2 rounded-full border border-indigo-400/30 bg-indigo-500/10 px-3.5 py-1 text-xs font-semibold tracking-widest text-indigo-300">
            <span className="h-2 w-2 rounded-full bg-indigo-400 animate-pulse" />
            STAGE 01 · CREATE ACCOUNT
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-white">
            NEXUS <span className="text-sky-400">OPS</span>
          </h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Create the owner account for your organization
          </p>
        </div>

        {error && (
          <div className="mb-5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-slate-300">
              Administrator Full Name
            </label>
            <input
              type="text"
              name="name"
              value={formData.name}
              onChange={handleChange}
              placeholder="Omkar Zanje"
              className="w-full rounded-xl border border-slate-700/80 bg-slate-950/70 px-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-slate-300">
              Work Email
            </label>
            <input
              type="email"
              name="email"
              value={formData.email}
              onChange={handleChange}
              placeholder="admin@organization.com"
              className="w-full rounded-xl border border-slate-700/80 bg-slate-950/70 px-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20"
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
              placeholder="Minimum 8 characters"
              className="w-full rounded-xl border border-slate-700/80 bg-slate-950/70 px-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="mt-2 w-full rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 py-3 text-sm font-semibold text-white shadow-[0_0_25px_rgba(14,165,233,0.4)] transition hover:from-sky-400 hover:to-indigo-500 disabled:opacity-60"
          >
            {loading ? "Creating account…" : "Create account and verify email →"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-400">
          Already have an organization?{" "}
          <Link to="/login" state={location.state} className="font-semibold text-sky-400 hover:text-sky-300">
            Sign In
          </Link>
        </p>
        <p className="mt-3 text-center text-xs text-slate-500">
          Joining a company workspace?{" "}
          <Link to="/join" className="font-semibold text-sky-400 hover:text-sky-300">Join with your work email</Link>
        </p>
      </div>
    </OpsBackdrop>
  );
};

export default Register;
