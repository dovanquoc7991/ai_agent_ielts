import { animated, dot, rect, shape } from './draw'

const WHEELS = [-49, -27, -5, 18].map((q) => dot(q, 1, 5, '#2C2C2C') + dot(q, 1, 2, '#B4B2A9')).join('')
/** `beam`: the headlight, at night only. */
export function train(night: boolean, beam = false): string {
  const g = night ? '#FAC775' : ''
  return (night && beam ? '<path d="M26-14L120-40V26L30-4Z" fill="url(#rm-beam)"/>' : '') + rect(-58, -25, 40, 24, '#D4537E', 4) + rect(-52, -19, 11, 9, g || '#FBEAF0') + rect(-36, -19, 11, 9, g || '#FBEAF0') + shape('M-14-25h26q18 5 18 24h-44Z', '#185FA5') + shape('M10-19h4q8 3 9 10H10Z', g || '#E6F1FB') + rect(-9, -19, 12, 9, g || '#E6F1FB') + rect(-58, -5, 88, 3, '#FAC775') + WHEELS
}

export function plane(night: boolean): string {
  return shape('M-40-22l-12-20h10l16 16Z', '#D4537E') + '<rect x="-46" y="-26" width="82" height="20" rx="10" fill="#fff" stroke="#185FA5" stroke-width="1.5"/>' + shape('M22-25h5q9 3 9 9H22Z', night ? '#FAC775' : '#85B7EB') + [-28, -17, -6, 5].map((x) => dot(x, -17, 3, night ? '#FAC775' : '#378ADD')).join('') + shape('M-4-12h16L-12 8h-9Z', '#185FA5') + (night ? animated('tw', dot(-10, 8, 3, '#E24B4A') + dot(-47, -42, 2.5, '#1D9E75')) : '')
}
