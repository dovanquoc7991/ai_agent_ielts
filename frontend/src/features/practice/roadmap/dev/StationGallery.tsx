import { useMemo, useState } from 'react'
import { useTheme } from '../../../../theme'
import { paint } from '../draw'
import { RoadmapDefs } from '../RoadmapDefs'
import { stationArt } from '../stationArt'
import { TOPICS } from '../stationScene'

const LEVELS = ['Basic', 'Fundamental', 'Advanced']
const TIMES = ['Day', 'Night']

/** Dev-only: every station drawing, also of topics that have no vocabulary yet. */
export default function StationGallery() {
  const [level, setLevel] = useState(0)
  const [night, setNight] = useState(useTheme().resolved === 'dark')
  const pictures = useMemo(() => TOPICS.map((topic, i) => paint(stationArt({ topic, percent: 0 }, i, i, level, night), night)), [level, night])
  return (
    <main style={{ padding: 16, background: night ? '#0E162C' : '#EAF3DE', color: night ? '#fff' : '#1F2937', minHeight: '100vh' }}>
      <RoadmapDefs />
      <h1 style={{ fontSize: 22 }}>Roadmap stations</h1>
      <div style={{ display: 'flex', gap: 16, margin: '12px 0' }}>
        <label>Level <select value={level} onChange={(e) => setLevel(Number(e.target.value))}>{LEVELS.map((name, i) => <option key={name} value={i}>{name}</option>)}</select></label>
        <label>Time <select value={Number(night)} onChange={(e) => setNight(e.target.value === '1')}>{TIMES.map((name, i) => <option key={name} value={i}>{name}</option>)}</select></label>
      </div>
      <ol style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 16, padding: 0, listStyle: 'none' }}>
        {TOPICS.map((topic, i) => (
          <li key={topic} id={`station-${i + 1}`} style={{ textAlign: 'center', fontSize: 14 }}>
            <svg viewBox="-115 -115 230 236" aria-hidden="true" dangerouslySetInnerHTML={{ __html: pictures[i] }} />
            {i + 1}. {topic.replaceAll('-', ' ')}
          </li>
        ))}
      </ol>
    </main>
  )
}
