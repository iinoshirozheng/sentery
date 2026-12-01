/** A gingerbread man on a pine-green medallion: the face of every winner. */
export function GingerbreadAvatar({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" role="img" aria-label="薑餅人" className={className}>
      <circle cx="32" cy="32" r="31" fill="#0E3B2A" stroke="#FFE07D" strokeOpacity="0.6" strokeWidth="2" />
      <g fill="#C47A3A" stroke="#8A4B1C" strokeWidth="1.5" strokeLinejoin="round">
        {/* arms, legs, then body and head on top so the joints are hidden */}
        <rect x="11" y="27" width="42" height="10" rx="5" />
        <rect x="22" y="38" width="9" height="19" rx="4.5" transform="rotate(12 26.5 40)" />
        <rect x="33" y="38" width="9" height="19" rx="4.5" transform="rotate(-12 37.5 40)" />
        <rect x="23" y="24" width="18" height="22" rx="8" />
        <circle cx="32" cy="17" r="10" />
      </g>
      <g fill="none" stroke="#FFFDF7" strokeWidth="1.6" strokeLinecap="round">
        {/* icing: smile, cuffs */}
        <path d="M27.5 19.5 Q32 23.5 36.5 19.5" />
        <path d="M15 29 v6 M49 29 v6" />
        <path d="M21.5 50.5 l6 1.5 M42.5 50.5 l-6 1.5" />
      </g>
      <circle cx="28" cy="15.5" r="1.5" fill="#3B1D0A" />
      <circle cx="36" cy="15.5" r="1.5" fill="#3B1D0A" />
      <circle cx="32" cy="31" r="1.9" fill="#DC2626" />
      <circle cx="32" cy="38" r="1.9" fill="#34D399" />
    </svg>
  );
}
