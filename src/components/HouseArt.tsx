/** Line-art house that draws itself, with lights turning on. Pure SVG + CSS. */
export function HouseArt({ className = "" }: { className?: string }) {
  const stroke = { stroke: "currentColor", strokeWidth: 2.2, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <svg viewBox="0 0 420 340" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="sun" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#d9a441" />
          <stop offset="1" stopColor="#c8553d" />
        </linearGradient>
      </defs>
      <circle cx="320" cy="90" r="46" fill="url(#sun)" opacity="0.9" className="animate-float" />
      {/* hills */}
      <path d="M0 300 C 80 260, 160 270, 230 292 S 360 300, 420 270 L420 340 L0 340 Z" fill="#6f8f72" opacity="0.18" />
      <path d="M0 318 C 90 296, 200 300, 300 318 S 400 320, 420 312 L420 340 L0 340 Z" fill="#6f8f72" opacity="0.28" />
      <g className="text-ink">
        {/* main house */}
        <path pathLength={1} className="draw-path" style={{ animationDelay: "0.1s" }} {...stroke} d="M90 300 V170 L180 100 L270 170 V300 Z" />
        <path pathLength={1} className="draw-path" style={{ animationDelay: "0.5s" }} {...stroke} d="M70 186 L180 96 L290 186" />
        <path pathLength={1} className="draw-path" style={{ animationDelay: "0.9s" }} {...stroke} d="M222 128 V92 H246 V146" />
        {/* door */}
        <path pathLength={1} className="draw-path" style={{ animationDelay: "1.2s" }} {...stroke} d="M162 300 V240 A18 18 0 0 1 198 240 V300" />
        {/* side house */}
        <path pathLength={1} className="draw-path" style={{ animationDelay: "0.7s" }} {...stroke} d="M270 300 V214 L322 176 L374 214 V300 Z" />
        <path pathLength={1} className="draw-path" style={{ animationDelay: "1.4s" }} {...stroke} d="M40 300 H400" />
      </g>
      {/* windows light up */}
      <rect x="112" y="196" width="34" height="30" rx="3" className="window-glow" fill="#f1e7d6" stroke="#14213d" strokeWidth="2" />
      <rect x="214" y="196" width="34" height="30" rx="3" className="window-glow" style={{ animationDelay: "2.6s" }} fill="#f1e7d6" stroke="#14213d" strokeWidth="2" />
      <rect x="306" y="228" width="32" height="28" rx="3" className="window-glow" style={{ animationDelay: "3s" }} fill="#f1e7d6" stroke="#14213d" strokeWidth="2" />
      <circle cx="166" cy="146" r="12" className="window-glow" style={{ animationDelay: "3.3s" }} fill="#f1e7d6" stroke="#14213d" strokeWidth="2" />
      {/* key */}
      <g className="animate-float" style={{ animationDelay: "-3s" }}>
        <circle cx="60" cy="96" r="14" fill="none" stroke="#c8553d" strokeWidth="3" />
        <path d="M74 96 H112 M100 96 V106 M108 96 V104" stroke="#c8553d" strokeWidth="3" strokeLinecap="round" />
      </g>
    </svg>
  );
}
