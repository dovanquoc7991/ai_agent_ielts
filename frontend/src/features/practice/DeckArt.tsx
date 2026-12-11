/** Flat 2D illustration of a word deck: a fan of coloured cards behind a white front card. Transparent background. */
export function DeckArt({ className }: { className?: string }) {
  return (
    <svg className={className} aria-hidden="true" focusable="false" viewBox="0 0 120 120">
      <rect x="14" y="30" width="92" height="60" rx="8" transform="rotate(9 60 60)" fill="#f08a76" />
      <rect x="14" y="30" width="92" height="60" rx="8" transform="rotate(-11 60 60)" fill="#f4c95d" />
      <rect x="14" y="30" width="92" height="60" rx="8" transform="rotate(-5 60 60)" fill="#8fd3b6" />
      <rect x="14" y="30" width="92" height="60" rx="8" fill="#ffffff" />
      <path d="M14 46V38a8 8 0 0 1 8-8h76a8 8 0 0 1 8 8v8z" fill="#3b7bd0" />
      <rect x="46" y="35" width="28" height="4.5" rx="2.25" fill="#ffffff" fillOpacity=".9" />
      <text x="60" y="73" textAnchor="middle" fontFamily="Inter, system-ui, sans-serif" fontWeight="800" fontSize="19" fill="#1f3a63">
        WORD
      </text>
      <rect x="44" y="79" width="32" height="3.5" rx="1.75" fill="#1f3a63" fillOpacity=".25" />
    </svg>
  )
}
