import { useState } from "react";
import { useNavigate } from "react-router-dom";
import OpsBackdrop from "../components/OpsBackdrop";
import { api } from "../services/api";

const industries = [
  { id: "Corporate IT", value: "corporate-it", desc: "Employee service, IT assets & internal support" },
  { id: "Healthcare Equipment", value: "healthcare-equipment", desc: "Biomedical equipment & maintenance readiness" },
  { id: "University & Research", value: "university", desc: "Campus resources, labs & research equipment" },
  { id: "Manufacturing", value: "manufacturing", desc: "Production equipment, downtime & inspections" },
  { id: "Facilities", value: "facilities", desc: "Buildings, systems & facility requests" },
  { id: "Logistics & Cold Chain", value: "logistics", desc: "Fleet, warehouse & refrigeration assets" },
  { id: "Media & Production", value: "media", desc: "Studios, production gear & equipment checkout" },
  { id: "Coworking & Innovation", value: "coworking", desc: "Shared spaces, meeting rooms & member support" },
];

const CreateOrg = () => {
  const navigate = useNavigate();
  const saved = (() => {
    try {
      return JSON.parse(localStorage.getItem("nexus_onboarding")) || {};
    } catch {
      return {};
    }
  })();

  const [orgName, setOrgName] = useState("");
  const [orgSize, setOrgSize] = useState("50-250");
  const [sector, setSector] = useState("Corporate IT");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const handleContinue = (e) => {
    e.preventDefault();
    if (!orgName.trim()) {
      setError("Please enter your Organization Name.");
      return;
    }

    setSaving(true);
    api('/v1/organizations', { method: 'POST', skipOrganization: true, body: JSON.stringify({ name: orgName.trim(), size: orgSize, industry: industries.find((item) => item.id === sector)?.value || 'corporate-it' }) })
      .then((organization) => {
        localStorage.setItem('organizationId', organization._id);
        localStorage.setItem('nexus_onboarding', JSON.stringify({ ...saved, organization: organization.name, organizationId: organization._id, orgSize, sector }));
        navigate('/dashboard');
      })
      .catch((err) => setError(err.message))
      .finally(() => setSaving(false));
  };

  return (
    <OpsBackdrop>
      <div className="w-full max-w-lg rounded-2xl border border-slate-700/60 bg-slate-900/75 p-8 shadow-[0_0_50px_rgba(14,165,233,0.18)] backdrop-blur-xl">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 inline-flex items-center gap-2 rounded-full border border-sky-400/30 bg-sky-500/10 px-3.5 py-1 text-xs font-semibold tracking-widest text-sky-300">
            <span className="h-2 w-2 rounded-full bg-sky-400 animate-pulse" />
            STAGE 02 · CREATE ORGANIZATION &amp; INDUSTRY
          </div>
          <h1 className="text-2xl font-bold text-white">
            Establish Your Workspace
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Define your organization identity and primary industry sector
          </p>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleContinue} className="space-y-5">
          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-slate-300">
              Organization Name
            </label>
            <input
              type="text"
              value={orgName}
              onChange={(e) => {
                setOrgName(e.target.value);
                if (error) setError("");
              }}
              placeholder="Apex Global Systems"
              className="w-full rounded-xl border border-slate-700/80 bg-slate-950/70 px-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-slate-300">
              Organization Scale
            </label>
            <select
              value={orgSize}
              onChange={(e) => setOrgSize(e.target.value)}
              className="w-full rounded-xl border border-slate-700/80 bg-slate-950/90 px-4 py-2.5 text-sm text-slate-100 outline-none focus:border-sky-400"
            >
              <option value="1-50">1 – 50 Operators</option>
              <option value="50-250">50 – 250 Operators</option>
              <option value="250-1000">250 – 1,000 Operators</option>
              <option value="1000+">1,000+ Enterprise</option>
            </select>
          </div>

          <div>
            <label className="mb-2 block text-xs font-medium uppercase tracking-wider text-slate-300">
              Industry Selection
            </label>
            <div className="grid max-h-72 grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2">
              {industries.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => setSector(item.id)}
                  className={`rounded-xl border p-3.5 text-left transition ${
                    sector === item.id
                      ? "border-sky-400 bg-sky-500/15 text-white"
                      : "border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700"
                  }`}
                >
                  <p className="text-sm font-semibold">{item.id}</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {item.desc}
                  </p>
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 py-3 text-sm font-semibold text-white shadow-[0_0_25px_rgba(14,165,233,0.4)] transition hover:from-sky-400 hover:to-indigo-500"
          >
            {saving ? 'Creating workspace…' : 'Launch workspace →'}
          </button>
        </form>
      </div>
    </OpsBackdrop>
  );
};

export default CreateOrg;
