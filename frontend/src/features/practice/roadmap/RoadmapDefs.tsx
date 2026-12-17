/** Clip and gradients the station drawings refer to; once per page that shows any. */
export function RoadmapDefs() {
  return (
    <svg className="rm-defs" width="0" height="0" aria-hidden="true">
      <defs>
        <clipPath id="rm-clip">
          <circle r="100" />
        </clipPath>
        <radialGradient id="rm-glow">
          <stop offset="0" stopColor="rgb(255,214,130)" stopOpacity=".6" />
          <stop offset="1" stopColor="rgb(255,214,130)" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="rm-beam">
          <stop offset="0" stopColor="rgb(255,236,170)" stopOpacity=".75" />
          <stop offset="1" stopColor="rgb(255,236,170)" stopOpacity="0" />
        </linearGradient>
      </defs>
    </svg>
  )
}
