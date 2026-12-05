export function BrandMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <rect width="40" height="40" rx="11" fill="#14213d" />
      <path d="M10 29 V19 L20 11 L30 19 V29" fill="none" stroke="#faf6ef" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />
      <rect x="17" y="21" width="6" height="8" rx="1.5" fill="#d9a441" />
    </svg>
  );
}
