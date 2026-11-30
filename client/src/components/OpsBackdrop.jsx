import { useState, useEffect } from "react";

const OpsBackdrop = ({ children }) => {
  const [mousePos, setMousePos] = useState({ x: 50, y: 50 });

  useEffect(() => {
    const handleMouseMove = (e) => {
      const x = (e.clientX / window.innerWidth) * 100;
      const y = (e.clientY / window.innerHeight) * 100;
      setMousePos({ x, y });
    };

    window.addEventListener("mousemove", handleMouseMove);
    return () => window.removeEventListener("mousemove", handleMouseMove);
  }, []);

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-slate-950 text-slate-100 flex items-center justify-center">
      {/* Custom Keyframe Animations */}
      <style>{`
        @keyframes spinSlow {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        @keyframes spinReverseSlow {
          from { transform: rotate(360deg); }
          to { transform: rotate(0deg); }
        }
        @keyframes pulseGlow {
          0%, 100% { opacity: 0.35; transform: scale(1); }
          50% { opacity: 0.75; transform: scale(1.06); }
        }
        .animate-orbit-cw {
          animation: spinSlow 36s linear infinite;
        }
        .animate-orbit-ccw {
          animation: spinReverseSlow 48s linear infinite;
        }
        .animate-core-pulse {
          animation: pulseGlow 6s ease-in-out infinite;
        }
      `}</style>

      {/* 1. Ambient Dark Radial Base + Cursor Spotlight */}
      <div
        className="pointer-events-none fixed inset-0 transition-opacity duration-300"
        style={{
          background: `radial-gradient(650px circle at ${mousePos.x}% ${mousePos.y}%, rgba(14, 165, 233, 0.14), transparent 70%)`,
        }}
      />

      {/* 2. Subtle Cyber Engineering Grid */}
      <div
        className="pointer-events-none fixed inset-0 opacity-20"
        style={{
          backgroundImage: `linear-gradient(to right, rgba(56, 189, 248, 0.15) 1px, transparent 1px),
                            linear-gradient(to bottom, rgba(56, 189, 248, 0.15) 1px, transparent 1px)`,
          backgroundSize: "48px 48px",
          maskImage:
            "radial-gradient(ellipse at center, black 40%, transparent 85%)",
          WebkitMaskImage:
            "radial-gradient(ellipse at center, black 40%, transparent 85%)",
        }}
      />

      {/* 3. Multi-Industry Orbit Rings & Glowing Sector Nodes */}
      <div className="pointer-events-none fixed inset-0 flex items-center justify-center">
        {/* Core Ambient Glow */}
        <div className="absolute h-72 w-72 rounded-full bg-sky-500/20 blur-3xl animate-core-pulse" />
        <div className="absolute h-96 w-96 rounded-full bg-indigo-600/15 blur-3xl" />

        {/* Inner Orbit Ring (Clockwise) */}
        <div className="relative h-[420px] w-[420px] md:h-[520px] md:w-[520px] rounded-full border border-sky-400/20 animate-orbit-cw">
          {/* Corporate Node */}
          <div className="absolute -top-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 rounded-full border border-sky-400/40 bg-slate-900/90 px-3 py-1 text-[10px] font-medium tracking-wider text-sky-300 shadow-[0_0_15px_rgba(56,189,248,0.4)]">
            <span className="h-2 w-2 rounded-full bg-sky-400 animate-ping" />
            CORPORATE
          </div>

          {/* Healthcare Node */}
          <div className="absolute -bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-slate-900/90 px-3 py-1 text-[10px] font-medium tracking-wider text-emerald-300 shadow-[0_0_15px_rgba(52,211,153,0.4)]">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            HEALTHCARE
          </div>
        </div>

        {/* Outer Orbit Ring (Counter-Clockwise) */}
        <div className="absolute h-[640px] w-[640px] md:h-[780px] md:w-[780px] rounded-full border border-dashed border-indigo-400/20 animate-orbit-ccw">
          {/* IT & Tech Node */}
          <div className="absolute top-1/2 -left-4 -translate-y-1/2 flex items-center gap-1.5 rounded-full border border-indigo-400/40 bg-slate-900/90 px-3 py-1 text-[10px] font-medium tracking-wider text-indigo-300 shadow-[0_0_15px_rgba(129,140,248,0.4)]">
            <span className="h-2 w-2 rounded-full bg-indigo-400" />
            IT &amp; TECH
          </div>

          {/* Education Node */}
          <div className="absolute top-1/2 -right-4 -translate-y-1/2 flex items-center gap-1.5 rounded-full border border-cyan-400/40 bg-slate-900/90 px-3 py-1 text-[10px] font-medium tracking-wider text-cyan-300 shadow-[0_0_15px_rgba(34,211,238,0.4)]">
            <span className="h-2 w-2 rounded-full bg-cyan-400" />
            EDUCATION
          </div>
        </div>
      </div>

      {/* 4. Foreground Content (Login / Register Glass Card) */}
      <div className="relative z-10 w-full flex items-center justify-center px-4">
        {children}
      </div>
    </div>
  );
};

export default OpsBackdrop;
