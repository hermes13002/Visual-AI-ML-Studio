interface KlarsynLogoProps {
  size?: "sm" | "md" | "lg";
  showWordmark?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: { icon: "h-6 w-6", text: "text-sm" },
  md: { icon: "h-8 w-8", text: "text-base" },
  lg: { icon: "h-10 w-10", text: "text-lg" },
};

export function KlarsynLogo({
  size = "md",
  showWordmark = true,
  className = "",
}: KlarsynLogoProps) {
  const s = SIZE_MAP[size];

  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg
        viewBox="0 0 64 64"
        fill="none"
        className={`${s.icon} shrink-0`}
        aria-hidden="true"
      >
        {/* Shaded 3D isometric glass facets */}
        <polygon
          points="32,6 54,19 32,32 10,19"
          fill="rgb(var(--lab-surface))"
          fillOpacity="0.92"
        />
        <polygon
          points="10,19 32,32 32,58 10,45"
          fill="rgb(var(--lab-cyan))"
          fillOpacity="0.14"
        />
        <polygon
          points="54,19 54,45 32,58 32,32"
          fill="rgb(var(--lab-emerald))"
          fillOpacity="0.13"
        />

        {/* Receding interior back edges */}
        <path
          d="M32 6 L32 32 M32 32 L10 45 M32 32 L54 45"
          stroke="rgb(var(--lab-text))"
          strokeOpacity="0.22"
          strokeWidth="1.6"
          strokeLinecap="round"
        />

        {/* Left blueprint cobalt branching nodes */}
        <path
          d="M32 32 C26 30 23 26 23 20 M32 32 C26 34 21 34 16.5 31.5 M32 32 C26 35 23 39 23 44.5"
          stroke="rgb(var(--lab-cyan))"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <circle cx="23" cy="19.5" r="2.6" fill="rgb(var(--lab-surface))" stroke="rgb(var(--lab-cyan))" strokeWidth="2.3" />
        <circle cx="16.5" cy="31.5" r="2.6" fill="rgb(var(--lab-surface))" stroke="rgb(var(--lab-cyan))" strokeWidth="2.3" />
        <circle cx="23" cy="44.5" r="2.6" fill="rgb(var(--lab-surface))" stroke="rgb(var(--lab-cyan))" strokeWidth="2.3" />

        {/* Right sage forest branching nodes */}
        <path
          d="M32 32 C38 30 41 26 41 20 M32 32 C38 34 43 34 47.5 31.5 M32 32 C38 35 41 39 41 44.5"
          stroke="rgb(var(--lab-emerald))"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <circle cx="41" cy="19.5" r="2.6" fill="rgb(var(--lab-surface))" stroke="rgb(var(--lab-emerald))" strokeWidth="2.3" />
        <circle cx="47.5" cy="31.5" r="2.6" fill="rgb(var(--lab-surface))" stroke="rgb(var(--lab-emerald))" strokeWidth="2.3" />
        <circle cx="41" cy="44.5" r="2.6" fill="rgb(var(--lab-surface))" stroke="rgb(var(--lab-emerald))" strokeWidth="2.3" />

        {/* Bold 3D foreground glass-cube frame */}
        <polygon
          points="32,6 54,19 54,45 32,58 10,45 10,19"
          stroke="rgb(var(--lab-text))"
          strokeWidth="3.2"
          strokeLinejoin="round"
        />
        <path
          d="M10 19 L32 32 L54 19 M32 32 L32 58"
          stroke="rgb(var(--lab-text))"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Central anchor node */}
        <circle
          cx="32"
          cy="32"
          r="4.2"
          fill="rgb(var(--lab-surface))"
          stroke="rgb(var(--lab-text))"
          strokeWidth="2.8"
        />
      </svg>

      {showWordmark && (
        <span className={`${s.text} font-bold tracking-tight text-lab-text`}>
          Klarsyn
        </span>
      )}
    </span>
  );
}

