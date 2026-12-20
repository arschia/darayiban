import { useId } from "react";

export function BrandMark() {
  const id = useId();
  return (
    <svg className="brand-mark" viewBox="0 0 512 512" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0.5" y2="1">
          <stop stopColor="#548cff" />
          <stop offset="1" stopColor="#3432ee" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="114" fill={`url(#${id})`} />
      <path d="M150 142V370 M256 211V370 M362 275V370" stroke="#ffffff" strokeWidth="72" strokeLinecap="round" />
    </svg>
  );
}
