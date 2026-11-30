import { useState } from "react";
import { Link } from "react-router-dom";
import OpsBackdrop from "../components/OpsBackdrop";

const sectors = [
  {
    name: "Corporate IT",
    metric: "Service desk",
    detail: "Employee support, IT assets, requests, access workflows, and internal operations.",
  },
  {
    name: "Healthcare Equipment",
    metric: "Equipment readiness",
    detail: "Biomedical equipment registry, maintenance, calibration, and inspections.",
  },
  {
    name: "University & Research",
    metric: "Campus operations",
    detail: "Computer labs, research equipment, classrooms, laboratories, and bookings.",
  },
  {
    name: "Manufacturing",
    metric: "Maintenance operations",
    detail: "Machinery, preventive maintenance, breakdowns, downtime, and inspections.",
  },
  { name: "Facilities", metric: "Building systems", detail: "Buildings, HVAC, elevators, generators, inspections, and service requests." },
  { name: "Logistics & Cold Chain", metric: "Fleet and warehouse", detail: "Vehicles, refrigeration assets, warehouse equipment, and availability." },
  { name: "Media & Production", metric: "Production gear", detail: "Cameras, lighting, audio equipment, studios, checkout, and bookings." },
  { name: "Coworking & Innovation", metric: "Shared spaces", detail: "Meeting rooms, workspace resources, member access, and reservations." },
];

const Landing = () => {
  const [selectedSector, setSelectedSector] = useState(sectors[0]);

  return (
    <OpsBackdrop>
      <div className="mx-auto w-full max-w-5xl py-10">
        {/* Top Public Navbar */}
        <nav className="mb-12 flex items-center justify-between rounded-2xl border border-slate-800/80 bg-slate-900/70 px-6 py-4 backdrop-blur-xl">
          <div className="text-xl font-bold tracking-tight text-white">
            NEXUS <span className="text-sky-400">OPS</span>
          </div>
          <div className="flex items-center gap-3">
            <Link
              to="/join"
              className="rounded-xl px-3 py-2 text-xs font-semibold text-slate-300 transition hover:text-white"
            >
              Join your company
            </Link>
            <Link
              to="/login"
              className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-300 transition hover:text-white"
            >
              Sign In
            </Link>
            <Link
              to="/register"
              className="rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-[0_0_20px_rgba(14,165,233,0.35)] transition hover:from-sky-400 hover:to-indigo-500"
            >
              Register Organization
            </Link>
          </div>
        </nav>

        {/* Hero Section (Public Website) */}
        <div className="mb-12 text-center">
          <div className="mx-auto mb-4 inline-flex items-center gap-2 rounded-full border border-sky-400/30 bg-sky-500/10 px-4 py-1 text-xs font-semibold tracking-widest text-sky-300">
            <span className="h-2 w-2 rounded-full bg-sky-400 animate-pulse" />
            ENTERPRISE COMMAND INFRASTRUCTURE
          </div>
          <h1 className="mx-auto max-w-3xl text-4xl font-extrabold tracking-tight text-white sm:text-5xl">
            Unify Every Operation Across Your{" "}
            <span className="bg-gradient-to-r from-sky-400 to-indigo-400 bg-clip-text text-transparent">
              Entire Organization
            </span>
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-sm text-slate-400 sm:text-base">
            Connect service requests, assets, maintenance, people, and shared resources in one configurable operations workspace.
          </p>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-4">
            <Link
              to="/register"
              className="rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-[0_0_25px_rgba(14,165,233,0.4)] transition hover:from-sky-400 hover:to-indigo-500"
            >
              Get Started — Register Organization
            </Link>
            <a
              href="#explore-product"
              className="rounded-xl border border-slate-700 bg-slate-900/80 px-6 py-3 text-sm font-semibold text-slate-200 transition hover:border-sky-400/50 hover:text-white"
            >
              Explore Product
            </a>
          </div>
        </div>

        {/* Explore Product Interactive Preview */}
        <div
          id="explore-product"
          className="rounded-2xl border border-slate-700/60 bg-slate-900/75 p-6 shadow-[0_0_50px_rgba(14,165,233,0.12)] backdrop-blur-xl sm:p-8"
        >
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-sky-400">
                Explore Product
              </p>
              <h2 className="text-lg font-bold text-white">
                Industry-Adaptive Operational Suites
              </h2>
            </div>
            <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-300">
              8 Configurable Industry Profiles
            </span>
          </div>

          <div className="mb-6 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {sectors.map((sec) => (
              <button
                key={sec.name}
                onClick={() => setSelectedSector(sec)}
                className={`rounded-xl border px-4 py-3 text-left transition ${
                  selectedSector.name === sec.name
                    ? "border-sky-400/60 bg-sky-500/15 text-white"
                    : "border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                }`}
              >
                <p className="text-sm font-semibold">{sec.name}</p>
                <p className="mt-0.5 text-[11px] text-sky-400">{sec.metric}</p>
              </button>
            ))}
          </div>

          <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-slate-950/80 p-5 sm:flex-row sm:items-center">
            <div>
              <h3 className="text-base font-semibold text-white">
                {selectedSector.name} Command Suite
              </h3>
              <p className="mt-1 text-sm text-slate-400">
                {selectedSector.detail}
              </p>
            </div>
            <Link
              to="/register"
              className="shrink-0 rounded-xl bg-sky-500 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-sky-400"
            >
              Launch {selectedSector.name} Setup →
            </Link>
          </div>
        </div>
      </div>
    </OpsBackdrop>
  );
};

export default Landing;
