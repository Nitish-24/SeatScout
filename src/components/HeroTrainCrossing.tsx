import React, { useState } from 'react';
import { Radar } from 'lucide-react';

export const HeroTrainCrossing: React.FC = () => {
  const [cycleKey, setCycleKey] = useState<number>(0);

  const handleReplayCrossing = () => {
    setCycleKey((prev) => prev + 1);
  };

  return (
    <div
      key={cycleKey}
      className="relative w-full max-w-3xl mx-auto h-32 sm:h-36 rounded-2xl overflow-hidden hero-rail-stage select-none"
    >
      {/* Crossing Railway Tracks & Animated Express Trains */}
      <svg
        viewBox="0 0 800 136"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full block"
        aria-hidden="true"
      >
        <defs>
          {/* Headlight Beam Gradients */}
          <linearGradient id="seatscout-beam-ltr" x1="0%" y1="50%" x2="100%" y2="50%">
            <stop offset="0%" stopColor="#60a5fa" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#60a5fa" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="seatscout-beam-rtl" x1="100%" y1="50%" x2="0%" y2="50%">
            <stop offset="0%" stopColor="#34d399" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#34d399" stopOpacity="0" />
          </linearGradient>

          {/* Train Body Gradients */}
          <linearGradient id="seatscout-train-a" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#1e3a8a" />
            <stop offset="55%" stopColor="#2563eb" />
            <stop offset="100%" stopColor="#38bdf8" />
          </linearGradient>
          <linearGradient id="seatscout-train-b" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#34d399" />
            <stop offset="45%" stopColor="#0d9488" />
            <stop offset="100%" stopColor="#0f766e" />
          </linearGradient>

          {/* Track Fade Edge Mask */}
          <linearGradient id="seatscout-track-fade" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="white" stopOpacity="0" />
            <stop offset="10%" stopColor="white" stopOpacity="1" />
            <stop offset="90%" stopColor="white" stopOpacity="1" />
            <stop offset="100%" stopColor="white" stopOpacity="0" />
          </linearGradient>
          <mask id="seatscout-stage-mask">
            <rect x="0" y="0" width="800" height="136" fill="url(#seatscout-track-fade)" />
          </mask>
        </defs>

        <g mask="url(#seatscout-stage-mask)">
          {/* Subtle Railway Blueprint Grid */}
          <g className="text-slate-400/20 dark:text-blue-400/10" stroke="currentColor" strokeWidth="1">
            <line x1="0" y1="34" x2="800" y2="34" strokeDasharray="4 8" />
            <line x1="0" y1="102" x2="800" y2="102" strokeDasharray="4 8" />
            <line x1="200" y1="0" x2="200" y2="136" strokeDasharray="4 8" />
            <line x1="400" y1="0" x2="400" y2="136" strokeDasharray="4 8" />
            <line x1="600" y1="0" x2="600" y2="136" strokeDasharray="4 8" />
          </g>

          {/* TRACK A: Bottom-Left to Top-Right (-7.125 deg through 400,68) */}
          <g transform="translate(400, 68) rotate(-7.125)">
            {/* Sleepers / Ties */}
            <line
              x1="-460"
              y1="0"
              x2="460"
              y2="0"
              className="text-slate-400/35 dark:text-slate-600/45"
              stroke="currentColor"
              strokeWidth="12"
              strokeDasharray="3 11"
            />
            {/* Steel Rails */}
            <line
              x1="-460"
              y1="-3.5"
              x2="460"
              y2="-3.5"
              className="text-blue-400/55 dark:text-blue-400/45"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <line
              x1="-460"
              y1="3.5"
              x2="460"
              y2="3.5"
              className="text-slate-400/60 dark:text-slate-500/60"
              stroke="currentColor"
              strokeWidth="1.5"
            />

            {/* TRAIN A: Gliding Left -> Right */}
            <g className="hero-train-ltr">
              {/* Speed motion streaks */}
              <line x1="-182" y1="-13" x2="-138" y2="-13" stroke="#60a5fa" strokeOpacity="0.45" strokeWidth="1.5" strokeLinecap="round" />
              <line x1="-198" y1="-8" x2="-142" y2="-8" stroke="#38bdf8" strokeOpacity="0.35" strokeWidth="1.2" strokeLinecap="round" />

              {/* Headlight Cone */}
              <polygon points="88,-10 176,-22 176,2 88,-5" fill="url(#seatscout-beam-ltr)" />

              {/* Rear Coach */}
              <rect x="-132" y="-19" width="66" height="15" rx="3" fill="url(#seatscout-train-a)" />
              <rect x="-126" y="-15" width="9" height="5" rx="1" fill="#e0f2fe" fillOpacity="0.92" />
              <rect x="-113" y="-15" width="9" height="5" rx="1" fill="#e0f2fe" fillOpacity="0.92" />
              <rect x="-100" y="-15" width="9" height="5" rx="1" fill="#e0f2fe" fillOpacity="0.92" />
              <rect x="-87" y="-15" width="9" height="5" rx="1" fill="#e0f2fe" fillOpacity="0.92" />
              <line x1="-132" y1="-7.5" x2="-66" y2="-7.5" stroke="#93c5fd" strokeWidth="1.2" />
              {/* Bogies */}
              <circle cx="-118" cy="-2.5" r="2.2" fill="#0f172a" stroke="#94a3b8" strokeWidth="0.8" />
              <circle cx="-110" cy="-2.5" r="2.2" fill="#0f172a" stroke="#94a3b8" strokeWidth="0.8" />
              <circle cx="-80" cy="-2.5" r="2.2" fill="#0f172a" stroke="#94a3b8" strokeWidth="0.8" />
              <circle cx="-72" cy="-2.5" r="2.2" fill="#0f172a" stroke="#94a3b8" strokeWidth="0.8" />

              {/* Connector */}
              <rect x="-66" y="-15" width="4" height="10" fill="#1e293b" />

              {/* Middle Coach */}
              <rect x="-62" y="-19" width="68" height="15" rx="3" fill="url(#seatscout-train-a)" />
              <rect x="-56" y="-15" width="9" height="5" rx="1" fill="#e0f2fe" fillOpacity="0.92" />
              <rect x="-43" y="-15" width="9" height="5" rx="1" fill="#e0f2fe" fillOpacity="0.92" />
              <rect x="-30" y="-15" width="9" height="5" rx="1" fill="#e0f2fe" fillOpacity="0.92" />
              <rect x="-17" y="-15" width="9" height="5" rx="1" fill="#e0f2fe" fillOpacity="0.92" />
              <rect x="-4" y="-15" width="6" height="5" rx="1" fill="#e0f2fe" fillOpacity="0.92" />
              <line x1="-62" y1="-7.5" x2="6" y2="-7.5" stroke="#93c5fd" strokeWidth="1.2" />
              {/* Pantograph */}
              <polyline points="-34,-19 -28,-24 -22,-19" fill="none" stroke="#60a5fa" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
              {/* Bogies */}
              <circle cx="-48" cy="-2.5" r="2.2" fill="#0f172a" stroke="#94a3b8" strokeWidth="0.8" />
              <circle cx="-40" cy="-2.5" r="2.2" fill="#0f172a" stroke="#94a3b8" strokeWidth="0.8" />
              <circle cx="-8" cy="-2.5" r="2.2" fill="#0f172a" stroke="#94a3b8" strokeWidth="0.8" />
              <circle cx="0" cy="-2.5" r="2.2" fill="#0f172a" stroke="#94a3b8" strokeWidth="0.8" />

              {/* Connector */}
              <rect x="6" y="-15" width="4" height="10" fill="#1e293b" />

              {/* Aerodynamic Lead Engine */}
              <path
                d="M10,-19 L64,-19 Q76,-19 88,-7 L88,-4 L10,-4 Z"
                fill="url(#seatscout-train-a)"
              />
              {/* Windshield & Cab */}
              <path d="M58,-16 L71,-16 Q78,-13 82,-9 L58,-9 Z" fill="#0f172a" fillOpacity="0.85" />
              <rect x="16" y="-15" width="9" height="5" rx="1" fill="#e0f2fe" fillOpacity="0.92" />
              <rect x="29" y="-15" width="9" height="5" rx="1" fill="#e0f2fe" fillOpacity="0.92" />
              <rect x="42" y="-15" width="9" height="5" rx="1" fill="#e0f2fe" fillOpacity="0.92" />
              <line x1="10" y1="-7.5" x2="86" y2="-7.5" stroke="#bae6fd" strokeWidth="1.4" />
              {/* Twin LED Headlight */}
              <circle cx="86" cy="-7.5" r="2.2" fill="#fef08a" />
              <circle cx="24" cy="-2.5" r="2.2" fill="#0f172a" stroke="#94a3b8" strokeWidth="0.8" />
              <circle cx="32" cy="-2.5" r="2.2" fill="#0f172a" stroke="#94a3b8" strokeWidth="0.8" />
              <circle cx="66" cy="-2.5" r="2.2" fill="#0f172a" stroke="#94a3b8" strokeWidth="0.8" />
              <circle cx="74" cy="-2.5" r="2.2" fill="#0f172a" stroke="#94a3b8" strokeWidth="0.8" />
            </g>
          </g>

          {/* TRACK B: Bottom-Right to Top-Left (+7.125 deg through 400,68) */}
          <g transform="translate(400, 68) rotate(7.125)">
            {/* Sleepers / Ties */}
            <line
              x1="-460"
              y1="0"
              x2="460"
              y2="0"
              className="text-slate-400/35 dark:text-slate-600/45"
              stroke="currentColor"
              strokeWidth="12"
              strokeDasharray="3 11"
            />
            {/* Steel Rails */}
            <line
              x1="-460"
              y1="-3.5"
              x2="460"
              y2="-3.5"
              className="text-emerald-500/45 dark:text-emerald-400/40"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <line
              x1="-460"
              y1="3.5"
              x2="460"
              y2="3.5"
              className="text-slate-400/60 dark:text-slate-500/60"
              stroke="currentColor"
              strokeWidth="1.5"
            />

            {/* TRAIN B: Gliding Right -> Left */}
            <g className="hero-train-rtl">
              {/* Speed motion streaks */}
              <line x1="138" y1="-13" x2="182" y2="-13" stroke="#34d399" strokeOpacity="0.45" strokeWidth="1.5" strokeLinecap="round" />
              <line x1="142" y1="-8" x2="198" y2="-8" stroke="#6ee7b7" strokeOpacity="0.35" strokeWidth="1.2" strokeLinecap="round" />

              {/* Headlight Cone (pointing Left) */}
              <polygon points="-88,-10 -176,-22 -176,2 -88,-5" fill="url(#seatscout-beam-rtl)" />

              {/* Aerodynamic Lead Engine (Facing Left) */}
              <path
                d="M-10,-19 L-64,-19 Q-76,-19 -88,-7 L-88,-4 L-10,-4 Z"
                fill="url(#seatscout-train-b)"
              />
              {/* Windshield & Cab */}
              <path d="M-58,-16 L-71,-16 Q-78,-13 -82,-9 L-58,-9 Z" fill="#0f172a" fillOpacity="0.85" />
              <rect x="-25" y="-15" width="9" height="5" rx="1" fill="#ecfdf5" fillOpacity="0.92" />
              <rect x="-38" y="-15" width="9" height="5" rx="1" fill="#ecfdf5" fillOpacity="0.92" />
              <rect x="-51" y="-15" width="9" height="5" rx="1" fill="#ecfdf5" fillOpacity="0.92" />
              <line x1="-86" y1="-7.5" x2="-10" y2="-7.5" stroke="#a7f3d0" strokeWidth="1.4" />
              {/* Twin LED Headlight */}
              <circle cx="-86" cy="-7.5" r="2.2" fill="#fef08a" />
              <circle cx="-74" cy="-2.5" r="2.2" fill="#0f172a" stroke="#94a3b8" strokeWidth="0.8" />
              <circle cx="-66" cy="-2.5" r="2.2" fill="#0f172a" stroke="#94a3b8" strokeWidth="0.8" />
              <circle cx="-32" cy="-2.5" r="2.2" fill="#0f172a" stroke="#94a3b8" strokeWidth="0.8" />
              <circle cx="-24" cy="-2.5" r="2.2" fill="#0f172a" stroke="#94a3b8" strokeWidth="0.8" />

              {/* Connector */}
              <rect x="-10" y="-15" width="4" height="10" fill="#1e293b" />

              {/* Middle Coach */}
              <rect x="-6" y="-19" width="68" height="15" rx="3" fill="url(#seatscout-train-b)" />
              <rect x="-2" y="-15" width="6" height="5" rx="1" fill="#ecfdf5" fillOpacity="0.92" />
              <rect x="8" y="-15" width="9" height="5" rx="1" fill="#ecfdf5" fillOpacity="0.92" />
              <rect x="21" y="-15" width="9" height="5" rx="1" fill="#ecfdf5" fillOpacity="0.92" />
              <rect x="34" y="-15" width="9" height="5" rx="1" fill="#ecfdf5" fillOpacity="0.92" />
              <rect x="47" y="-15" width="9" height="5" rx="1" fill="#ecfdf5" fillOpacity="0.92" />
              <line x1="-6" y1="-7.5" x2="62" y2="-7.5" stroke="#6ee7b7" strokeWidth="1.2" />
              {/* Pantograph */}
              <polyline points="22,-19 28,-24 34,-19" fill="none" stroke="#34d399" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
              {/* Bogies */}
              <circle cx="0" cy="-2.5" r="2.2" fill="#0f172a" stroke="#94a3b8" strokeWidth="0.8" />
              <circle cx="8" cy="-2.5" r="2.2" fill="#0f172a" stroke="#94a3b8" strokeWidth="0.8" />
              <circle cx="40" cy="-2.5" r="2.2" fill="#0f172a" stroke="#94a3b8" strokeWidth="0.8" />
              <circle cx="48" cy="-2.5" r="2.2" fill="#0f172a" stroke="#94a3b8" strokeWidth="0.8" />

              {/* Connector */}
              <rect x="62" y="-15" width="4" height="10" fill="#1e293b" />

              {/* Rear Coach */}
              <rect x="66" y="-19" width="66" height="15" rx="3" fill="url(#seatscout-train-b)" />
              <rect x="78" y="-15" width="9" height="5" rx="1" fill="#ecfdf5" fillOpacity="0.92" />
              <rect x="91" y="-15" width="9" height="5" rx="1" fill="#ecfdf5" fillOpacity="0.92" />
              <rect x="104" y="-15" width="9" height="5" rx="1" fill="#ecfdf5" fillOpacity="0.92" />
              <rect x="117" y="-15" width="9" height="5" rx="1" fill="#ecfdf5" fillOpacity="0.92" />
              <line x1="66" y1="-7.5" x2="132" y2="-7.5" stroke="#6ee7b7" strokeWidth="1.2" />
              {/* Bogies */}
              <circle cx="72" cy="-2.5" r="2.2" fill="#0f172a" stroke="#94a3b8" strokeWidth="0.8" />
              <circle cx="80" cy="-2.5" r="2.2" fill="#0f172a" stroke="#94a3b8" strokeWidth="0.8" />
              <circle cx="110" cy="-2.5" r="2.2" fill="#0f172a" stroke="#94a3b8" strokeWidth="0.8" />
              <circle cx="118" cy="-2.5" r="2.2" fill="#0f172a" stroke="#94a3b8" strokeWidth="0.8" />
            </g>
          </g>

          {/* Diamond Junction Node Marker at Exact Track Intersection (400, 68) */}
          <circle
            cx="400"
            cy="68"
            r="5"
            className="text-blue-500/40 dark:text-blue-400/50"
            fill="currentColor"
          />
          <circle
            cx="400"
            cy="68"
            r="10"
            fill="none"
            className="text-blue-500/35 dark:text-blue-400/35"
            stroke="currentColor"
            strokeWidth="1"
            strokeDasharray="2 3"
          />
        </g>
      </svg>

      {/* Expanding Intersection Signal Rings */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 w-24 h-24 rounded-full border-2 border-blue-500/60 dark:border-sky-400/70 hero-signal-ripple"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 w-28 h-28 rounded-full border border-emerald-500/50 dark:border-emerald-400/60 hero-signal-ripple-outer"
      />

      {/* SeatScout Popup Appearing at Point of Intersection */}
      <button
        type="button"
        onClick={handleReplayCrossing}
        aria-label="SeatScout intersection animation — click to replay crossing"
        title="Click to replay train crossing"
        className="hero-intersection-popup hero-seatscout-popup-card absolute left-1/2 top-1/2 z-10 px-4 py-2 rounded-2xl flex items-center gap-2.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 whitespace-nowrap"
      >
        <span className="w-7 h-7 rounded-xl bg-gradient-to-tr from-blue-600 to-sky-500 flex items-center justify-center shrink-0 shadow-sm">
          <Radar className="w-4 h-4 text-white-always" />
        </span>
        <span className="text-left leading-tight">
          <span className="block text-sm sm:text-base font-extrabold tracking-tight font-display">
            Seat<span className="text-blue-600 dark:text-sky-400">Scout</span>
          </span>
          <span className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 tracking-wide">
            Live Berth Radar
          </span>
        </span>
      </button>
    </div>
  );
};
