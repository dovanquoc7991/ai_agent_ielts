/** A small (32px) goal ring for the collapsed rail: the percent reached, as a progress bar. */
export function MiniRing({ percent, label }: { percent: number; label: string }) {
  const radius = 13
  const circumference = 2 * Math.PI * radius
  return (
    <svg className="mini-ring" viewBox="0 0 32 32" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
      <circle className="mini-ring__track" cx="16" cy="16" r={radius} />
      <circle
        className="mini-ring__value"
        cx="16"
        cy="16"
        r={radius}
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - percent / 100)}
      />
      <text x="16" y="16">{percent}</text>
    </svg>
  )
}
