/**
 * Slide 1: The Test Room online, a computer showing a test (brand mark, timer, passage, answer options and
 * question numbers) (decorative).
 */
export function TestRoomArt() {
  return (
    <svg viewBox="0 0 360 280" className="sart" focusable="false" aria-hidden="true">
      <ellipse className="sart__track" cx="180" cy="262" rx="160" ry="10" />
      <g className="sart__in">
        <rect className="sart__panel" x="36" y="26" width="288" height="200" rx="16" />
        <path className="sart__panel sart__panel--back" d="M14 232h332l-10 16a10 10 0 0 1-8.5 5h-295a10 10 0 0 1-8.5-5z" />
        <image href="/brand/ttr-logo-mark.png" x="52" y="36" width="40" height="30" preserveAspectRatio="xMidYMid meet" />
        <rect className="sart__line" x="100" y="47" width="80" height="8" rx="4" />
        <g transform="translate(296 51)">
          <circle className="sart__ring" r="13" />
          <g className="sart__spin">
            <circle r="9" fill="none" />
            <path className="sart__stroke sart__stroke--accent" d="M0 -8 V0" />
          </g>
        </g>
        <path className="sart__ring" d="M36 72h288" />
        {/* Reading passage on the left, answers on the right. */}
        {[86, 100, 114, 128, 142, 156, 170].map((y, i) => (
          <rect key={y} className={i === 2 ? 'sart__line sart__line--mark' : 'sart__line'} x="52" y={y} width={i % 3 === 1 ? 92 : 112} height="7" rx="3.5" />
        ))}
        {[88, 116, 144].map((y, i) => (
          <g key={y}>
            <rect className="sart__panel" x="186" y={y} width="122" height="22" rx="7" />
            <circle className={i === 1 ? 'sart__dot--accent' : 'sart__line'} cx="199" cy={y + 11} r="5" />
            <rect className={i === 1 ? 'sart__line sart__line--mark' : 'sart__line'} x="212" y={y + 8} width="74" height="6" rx="3" />
          </g>
        ))}
        {Array.from({ length: 10 }, (_, i) => (
          <rect key={i} className={i < 4 ? 'sart__badge' : 'sart__line'} x={52 + i * 26} y="196" width="18" height="16" rx="4" />
        ))}
      </g>
    </svg>
  )
}
