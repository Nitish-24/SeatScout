import React, { useEffect, useRef } from 'react';

const AmbientTrainSilhouetteLtr: React.FC<{ variant?: 'express' | 'bullet' }> = ({ variant = 'express' }) => {
  const isBullet = variant === 'bullet';
  return (
    <svg
      width="280"
      height="20"
      viewBox="0 0 280 20"
      fill="none"
      className="block"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`amb-beam-ltr-${variant}`} x1="0%" y1="50%" x2="100%" y2="50%">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.28" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Soft Headlight Beam */}
      <polygon points="222,8 278,1 278,17 222,13" fill={`url(#amb-beam-ltr-${variant})`} />

      {/* Motion Tail Lines */}
      <line x1="0" y1="7" x2="26" y2="7" stroke="currentColor" strokeOpacity="0.16" strokeWidth="1" strokeLinecap="round" />
      <line x1="8" y1="11" x2="28" y2="11" stroke="currentColor" strokeOpacity="0.12" strokeWidth="1" strokeLinecap="round" />

      {/* Coach 1 */}
      <rect x="30" y="5" width="54" height="10" rx="2" fill="currentColor" fillOpacity="0.16" />
      <rect x="35" y="7.5" width="7" height="3" rx="0.8" fill="currentColor" fillOpacity="0.26" />
      <rect x="45" y="7.5" width="7" height="3" rx="0.8" fill="currentColor" fillOpacity="0.26" />
      <rect x="55" y="7.5" width="7" height="3" rx="0.8" fill="currentColor" fillOpacity="0.26" />
      <rect x="65" y="7.5" width="7" height="3" rx="0.8" fill="currentColor" fillOpacity="0.26" />
      <rect x="75" y="7.5" width="5" height="3" rx="0.8" fill="currentColor" fillOpacity="0.26" />

      {/* Connector */}
      <rect x="84" y="7" width="3" height="7" fill="currentColor" fillOpacity="0.12" />

      {/* Coach 2 */}
      <rect x="87" y="5" width="56" height="10" rx="2" fill="currentColor" fillOpacity="0.18" />
      <rect x="92" y="7.5" width="7" height="3" rx="0.8" fill="currentColor" fillOpacity="0.28" />
      <rect x="102" y="7.5" width="7" height="3" rx="0.8" fill="currentColor" fillOpacity="0.28" />
      <rect x="112" y="7.5" width="7" height="3" rx="0.8" fill="currentColor" fillOpacity="0.28" />
      <rect x="122" y="7.5" width="7" height="3" rx="0.8" fill="currentColor" fillOpacity="0.28" />
      <rect x="132" y="7.5" width="6" height="3" rx="0.8" fill="currentColor" fillOpacity="0.28" />

      {/* Connector */}
      <rect x="143" y="7" width="3" height="7" fill="currentColor" fillOpacity="0.12" />

      {/* Lead Engine */}
      {isBullet ? (
        <path
          d="M146,5 L200,5 Q214,5 224,13.5 L224,15 L146,15 Z"
          fill="currentColor"
          fillOpacity="0.22"
        />
      ) : (
        <path
          d="M146,5 L208,5 Q218,5 224,11 L224,15 L146,15 Z"
          fill="currentColor"
          fillOpacity="0.21"
        />
      )}
      <rect x="152" y="7.5" width="8" height="3" rx="0.8" fill="currentColor" fillOpacity="0.3" />
      <rect x="164" y="7.5" width="8" height="3" rx="0.8" fill="currentColor" fillOpacity="0.3" />
      <rect x="176" y="7.5" width="8" height="3" rx="0.8" fill="currentColor" fillOpacity="0.3" />
      <circle cx="222" cy="11.5" r="1.5" fill="currentColor" fillOpacity="0.45" />
    </svg>
  );
};

const AmbientTrainSilhouetteRtl: React.FC = () => {
  return (
    <svg
      width="260"
      height="20"
      viewBox="0 0 260 20"
      fill="none"
      className="block"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="amb-beam-rtl" x1="100%" y1="50%" x2="0%" y2="50%">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.25" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Soft Headlight Beam Facing Left */}
      <polygon points="56,8 2,1 2,17 56,13" fill="url(#amb-beam-rtl)" />

      {/* Lead Engine Facing Left */}
      <path
        d="M132,5 L74,5 Q64,5 56,12 L56,15 L132,15 Z"
        fill="currentColor"
        fillOpacity="0.2"
      />
      <rect x="80" y="7.5" width="8" height="3" rx="0.8" fill="currentColor" fillOpacity="0.28" />
      <rect x="92" y="7.5" width="8" height="3" rx="0.8" fill="currentColor" fillOpacity="0.28" />
      <rect x="104" y="7.5" width="8" height="3" rx="0.8" fill="currentColor" fillOpacity="0.28" />
      <rect x="116" y="7.5" width="8" height="3" rx="0.8" fill="currentColor" fillOpacity="0.28" />
      <circle cx="58" cy="11.5" r="1.5" fill="currentColor" fillOpacity="0.4" />

      {/* Connector */}
      <rect x="132" y="7" width="3" height="7" fill="currentColor" fillOpacity="0.12" />

      {/* Coach 1 */}
      <rect x="135" y="5" width="54" height="10" rx="2" fill="currentColor" fillOpacity="0.17" />
      <rect x="140" y="7.5" width="7" height="3" rx="0.8" fill="currentColor" fillOpacity="0.26" />
      <rect x="150" y="7.5" width="7" height="3" rx="0.8" fill="currentColor" fillOpacity="0.26" />
      <rect x="160" y="7.5" width="7" height="3" rx="0.8" fill="currentColor" fillOpacity="0.26" />
      <rect x="170" y="7.5" width="7" height="3" rx="0.8" fill="currentColor" fillOpacity="0.26" />

      {/* Connector */}
      <rect x="189" y="7" width="3" height="7" fill="currentColor" fillOpacity="0.12" />

      {/* Coach 2 */}
      <rect x="192" y="5" width="46" height="10" rx="2" fill="currentColor" fillOpacity="0.15" />
      <rect x="197" y="7.5" width="7" height="3" rx="0.8" fill="currentColor" fillOpacity="0.24" />
      <rect x="207" y="7.5" width="7" height="3" rx="0.8" fill="currentColor" fillOpacity="0.24" />
      <rect x="217" y="7.5" width="7" height="3" rx="0.8" fill="currentColor" fillOpacity="0.24" />

      {/* Motion Tail Lines */}
      <line x1="242" y1="7" x2="260" y2="7" stroke="currentColor" strokeOpacity="0.15" strokeWidth="1" strokeLinecap="round" />
      <line x1="240" y1="11" x2="256" y2="11" stroke="currentColor" strokeOpacity="0.11" strokeWidth="1" strokeLinecap="round" />
    </svg>
  );
};

export const AmbientRailwayBackground: React.FC = () => {
  const glowRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const coarsePointer = window.matchMedia('(pointer: coarse)').matches;
    if (reducedMotion || coarsePointer) return;

    let rafId: number | null = null;
    let targetX = window.innerWidth * 0.5;
    let targetY = window.innerHeight * 0.35;

    const handleMouseMove = (e: MouseEvent) => {
      targetX = e.clientX;
      targetY = e.clientY;
      if (rafId === null) {
        rafId = window.requestAnimationFrame(() => {
          if (glowRef.current) {
            glowRef.current.style.transform = `translate3d(${targetX - 210}px, ${targetY - 210}px, 0)`;
          }
          rafId = null;
        });
      }
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-0 overflow-hidden select-none"
    >
      {/* Subtle Pointer-Following Ambient Rail Glow */}
      <div
        ref={glowRef}
        className="hidden sm:block absolute top-0 left-0 w-[420px] h-[420px] rounded-full blur-3xl bg-blue-500/[0.045] dark:bg-blue-500/[0.07] transition-opacity duration-300"
        style={{ transform: 'translate3d(calc(50vw - 210px), calc(30vh - 210px), 0)' }}
      />

      {/* Corridor 1 (Upper Track — Left to Right) */}
      <div className="absolute inset-x-0 top-[20%] h-6">
        <div className="absolute inset-x-0 top-[15px] h-px ambient-rail-hairline" />
        <div className="absolute inset-x-0 top-[14px] h-[3px] ambient-track-line" />
        <div className="ambient-train-ltr-slow text-blue-700 dark:text-blue-400">
          <AmbientTrainSilhouetteLtr variant="express" />
        </div>
      </div>

      {/* Corridor 2 (Middle Track — Right to Left) */}
      <div className="absolute inset-x-0 top-[56%] h-6">
        <div className="absolute inset-x-0 top-[15px] h-px ambient-rail-hairline" />
        <div className="absolute inset-x-0 top-[14px] h-[3px] ambient-track-line" />
        <div className="ambient-train-rtl-slow text-emerald-700 dark:text-sky-400">
          <AmbientTrainSilhouetteRtl />
        </div>
      </div>

      {/* Corridor 3 (Lower Track — Left to Right) */}
      <div className="absolute inset-x-0 top-[85%] h-6">
        <div className="absolute inset-x-0 top-[15px] h-px ambient-rail-hairline" />
        <div className="absolute inset-x-0 top-[14px] h-[3px] ambient-track-line" />
        <div className="ambient-train-ltr-fast text-blue-800 dark:text-blue-300">
          <AmbientTrainSilhouetteLtr variant="bullet" />
        </div>
      </div>
    </div>
  );
};
