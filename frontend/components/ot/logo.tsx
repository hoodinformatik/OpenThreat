import { cn } from "@/lib/utils";

/** OpenThreat mark: a shield outline with a radar sweep and a live dot. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={cn("h-8 w-8", className)} aria-hidden>
      <defs>
        <linearGradient id="ot-g" x1="4" y1="2" x2="28" y2="30" gradientUnits="userSpaceOnUse">
          <stop stopColor="hsl(var(--primary))" />
          <stop offset="1" stopColor="hsl(var(--primary))" stopOpacity="0.35" />
        </linearGradient>
      </defs>
      <path
        d="M16 2.5 4.5 6.8v8.4c0 7 4.9 12.4 11.5 14.3 6.6-1.9 11.5-7.3 11.5-14.3V6.8L16 2.5Z"
        stroke="url(#ot-g)"
        strokeWidth="2"
        strokeLinejoin="round"
        fill="hsl(var(--primary) / 0.08)"
      />
      <path d="M16 16 L16 8.5 A7.5 7.5 0 0 1 22.9 13.2 Z" fill="hsl(var(--primary) / 0.35)" />
      <circle cx="16" cy="16" r="7.5" stroke="hsl(var(--primary) / 0.35)" strokeWidth="1" />
      <circle cx="16" cy="16" r="3.5" stroke="hsl(var(--primary) / 0.5)" strokeWidth="1" />
      <circle cx="19.6" cy="12.6" r="1.6" fill="hsl(var(--sev-critical))" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className="font-display text-[17px] font-semibold tracking-tight text-foreground">
        Open<span className="text-primary">Threat</span>
      </span>
    </span>
  );
}
