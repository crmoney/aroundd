import getStroke from 'perfect-freehand'

export const DRAWING_WIDTH = 1000
export const DRAWING_HEIGHT = 1300
export const JOURNAL_MIN_HEIGHT = DRAWING_HEIGHT
export const JOURNAL_MAX_HEIGHT = 20000
export const MAX_DRAWING_STROKES = 2000
export const DRAWING_DISPLAY_PADDING = 24

export const ALLOWED_DRAWING_INKS = [
  '#09637E',
  '#B0532E',
  '#1D2B30',
  '#8C5A2B',
  '#2F6B4F',
] as const

export type DrawingInk = (typeof ALLOWED_DRAWING_INKS)[number]
export type DrawingTool = 'pen' | 'marker'

export type VisitDrawingStroke = {
  c: DrawingInk
  t: DrawingTool
  p: number[]
}

export type VisitDrawing = {
  v: 1
  w: typeof DRAWING_WIDTH
  h: number
  strokes: VisitDrawingStroke[]
}

export type StrokeBBox = {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

function isDrawingTool(value: unknown): value is DrawingTool {
  return value === 'pen' || value === 'marker'
}

function normalizeInk(value: unknown): DrawingInk | null {
  if (typeof value !== 'string') return null
  const upper = value.toUpperCase()
  const match = ALLOWED_DRAWING_INKS.find((ink) => ink.toUpperCase() === upper)
  return match ?? null
}

function sanitizeFlatPoints(raw: unknown): number[] | null {
  if (!Array.isArray(raw) || raw.length < 6 || raw.length % 3 !== 0) return null

  const points: number[] = []
  for (const value of raw) {
    if (typeof value !== 'number' || !Number.isFinite(value)) return null
  }

  for (let index = 0; index < raw.length; index += 3) {
    const x = Math.round(Math.max(0, Math.min(DRAWING_WIDTH, raw[index] as number)))
    const y = Math.round(Math.max(0, Math.min(JOURNAL_MAX_HEIGHT, raw[index + 1] as number)))
    const pressure = Math.round(
      Math.max(0, Math.min(100, raw[index + 2] as number)),
    )
    points.push(x, y, pressure)
  }

  return points
}

function sanitizeStroke(raw: unknown): VisitDrawingStroke | null {
  if (!raw || typeof raw !== 'object') return null
  const stroke = raw as Record<string, unknown>
  const color = normalizeInk(stroke.c)
  if (!color || !isDrawingTool(stroke.t)) return null
  const points = sanitizeFlatPoints(stroke.p)
  if (!points) return null
  return { c: color, t: stroke.t, p: points }
}

export function sanitizeVisitDrawing(raw: unknown): VisitDrawing | null {
  if (raw == null) return null
  if (typeof raw !== 'object') return null

  const value = raw as Record<string, unknown>
  if (value.v !== 1) return null
  if (value.w !== DRAWING_WIDTH) return null
  if (typeof value.h !== 'number' || value.h < JOURNAL_MIN_HEIGHT || value.h > JOURNAL_MAX_HEIGHT) {
    return null
  }
  if (!Array.isArray(value.strokes)) return null

  const strokes: VisitDrawingStroke[] = []
  for (const entry of value.strokes) {
    if (strokes.length >= MAX_DRAWING_STROKES) break
    const stroke = sanitizeStroke(entry)
    if (stroke) strokes.push(stroke)
  }

  if (strokes.length === 0) return null

  const storedHeight =
    typeof value.h === 'number' && value.h >= JOURNAL_MIN_HEIGHT ? value.h : JOURNAL_MIN_HEIGHT

  return {
    v: 1,
    w: DRAWING_WIDTH,
    h: storedHeight,
    strokes,
  }
}

export function isDrawingEmpty(strokes: VisitDrawingStroke[]): boolean {
  return strokes.length === 0
}

export function drawingFromStrokes(
  strokes: VisitDrawingStroke[],
  pageHeight: number,
): VisitDrawing | null {
  if (isDrawingEmpty(strokes)) return null
  const h = Math.max(JOURNAL_MIN_HEIGHT, Math.min(JOURNAL_MAX_HEIGHT, Math.round(pageHeight)))
  return {
    v: 1,
    w: DRAWING_WIDTH,
    h,
    strokes: strokes.slice(0, MAX_DRAWING_STROKES),
  }
}

export function strokeCountBucket(count: number): '1-10' | '11-50' | '51+' {
  if (count <= 10) return '1-10'
  if (count <= 50) return '11-50'
  return '51+'
}

function pointsFromFlat(flat: number[]): [number, number, number][] {
  const points: [number, number, number][] = []
  for (let index = 0; index < flat.length; index += 3) {
    points.push([flat[index], flat[index + 1], flat[index + 2] / 100])
  }
  return points
}

function getSvgPathFromOutline(outline: number[][]): string {
  if (outline.length === 0) return ''

  return outline
    .map(([x, y], index) => {
      if (index === 0) return `M ${x} ${y}`
      const [nx, ny] = outline[(index + 1) % outline.length]
      return `Q ${x} ${y} ${(x + nx) / 2} ${(y + ny) / 2}`
    })
    .concat(['Z'])
    .join(' ')
}

export function getStrokeSvgPath(stroke: VisitDrawingStroke): string {
  const points = pointsFromFlat(stroke.p)
  if (points.length === 0) return ''

  const outline = getStroke(points, {
    size: stroke.t === 'marker' ? 12 : 4,
    thinning: stroke.t === 'marker' ? 0 : 0.6,
    smoothing: 0.5,
    streamline: 0.5,
  })

  return getSvgPathFromOutline(outline)
}

const strokePathCache = new Map<string, string>()
const strokeBBoxCache = new Map<string, StrokeBBox>()
const MAX_PATH_CACHE = 5000

function strokeCacheKey(stroke: VisitDrawingStroke): string {
  return `${stroke.c}|${stroke.t}|${stroke.p.join(',')}`
}

export function getCachedStrokeSvgPath(stroke: VisitDrawingStroke): string {
  const key = strokeCacheKey(stroke)
  const cached = strokePathCache.get(key)
  if (cached !== undefined) return cached

  const path = getStrokeSvgPath(stroke)
  if (strokePathCache.size >= MAX_PATH_CACHE) {
    strokePathCache.clear()
    strokeBBoxCache.clear()
  }
  strokePathCache.set(key, path)
  return path
}

export function getStrokeBBox(stroke: VisitDrawingStroke): StrokeBBox {
  const key = strokeCacheKey(stroke)
  const cached = strokeBBoxCache.get(key)
  if (cached) return cached

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  for (let index = 0; index < stroke.p.length; index += 3) {
    const x = stroke.p[index]
    const y = stroke.p[index + 1]
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }

  const bbox = { minX, minY, maxX, maxY }
  strokeBBoxCache.set(key, bbox)
  return bbox
}

function getEraserPathBBox(samples: DrawingPoint[], radius: number): StrokeBBox {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  for (const sample of samples) {
    minX = Math.min(minX, sample.x - radius)
    minY = Math.min(minY, sample.y - radius)
    maxX = Math.max(maxX, sample.x + radius)
    maxY = Math.max(maxY, sample.y + radius)
  }

  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0 }
  }

  return { minX, minY, maxX, maxY }
}

function bboxesOverlap(a: StrokeBBox, b: StrokeBBox): boolean {
  return !(
    a.maxX < b.minX ||
    a.minX > b.maxX ||
    a.maxY < b.minY ||
    a.minY > b.maxY
  )
}

export function getDrawingMaxY(strokes: VisitDrawingStroke[]): number {
  let maxY = 0
  for (const stroke of strokes) {
    for (let index = 1; index < stroke.p.length; index += 3) {
      maxY = Math.max(maxY, stroke.p[index])
    }
  }
  return maxY
}

export function getDrawingDisplayHeight(strokes: VisitDrawingStroke[]): number {
  const maxY = getDrawingMaxY(strokes)
  if (maxY <= 0) return 0
  return Math.min(DRAWING_HEIGHT, maxY + DRAWING_DISPLAY_PADDING)
}

export const ERASER_RADIUS = 16

export type DrawingPoint = {
  x: number
  y: number
}

export function clientToDrawingCoords(
  areaElement: HTMLElement,
  clientX: number,
  clientY: number,
  pageHeight = DRAWING_HEIGHT,
): DrawingPoint {
  const rect = areaElement.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) {
    return { x: 0, y: 0 }
  }

  const relX = clientX - rect.left
  const relY = clientY - rect.top
  return {
    x: Math.round(Math.max(0, Math.min(DRAWING_WIDTH, (relX / rect.width) * DRAWING_WIDTH))),
    y: Math.round(Math.max(0, Math.min(pageHeight, (relY / rect.height) * pageHeight))),
  }
}

function distanceSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx
  const dy = ay - by
  return dx * dx + dy * dy
}

function pointToSegmentDistanceSq(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1
  const dy = y2 - y1
  if (dx === 0 && dy === 0) {
    return distanceSq(px, py, x1, y1)
  }

  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)))
  const projX = x1 + t * dx
  const projY = y1 + t * dy
  return distanceSq(px, py, projX, projY)
}

function isPointErased(
  x: number,
  y: number,
  eraserSamples: DrawingPoint[],
  radius: number,
): boolean {
  const radiusSq = radius * radius

  for (const sample of eraserSamples) {
    if (distanceSq(x, y, sample.x, sample.y) <= radiusSq) return true
  }

  for (let index = 0; index < eraserSamples.length - 1; index += 1) {
    const start = eraserSamples[index]
    const end = eraserSamples[index + 1]
    if (
      pointToSegmentDistanceSq(x, y, start.x, start.y, end.x, end.y) <= radiusSq
    ) {
      return true
    }
  }

  return false
}

function splitStrokeAfterErase(
  stroke: VisitDrawingStroke,
  eraserSamples: DrawingPoint[],
  radius: number,
): VisitDrawingStroke[] {
  const segments: VisitDrawingStroke[] = []
  let current: number[] = []

  for (let index = 0; index < stroke.p.length; index += 3) {
    const x = stroke.p[index]
    const y = stroke.p[index + 1]
    const pressure = stroke.p[index + 2]

    if (isPointErased(x, y, eraserSamples, radius)) {
      if (current.length >= 6) {
        segments.push({ c: stroke.c, t: stroke.t, p: current })
      }
      current = []
      continue
    }

    current.push(x, y, pressure)
  }

  if (current.length >= 6) {
    segments.push({ c: stroke.c, t: stroke.t, p: current })
  }

  return segments
}

export function eraseStrokesAlongPath(
  strokes: VisitDrawingStroke[],
  eraserSamples: DrawingPoint[],
  radius = ERASER_RADIUS,
): VisitDrawingStroke[] {
  if (eraserSamples.length === 0) return strokes

  const eraserBBox = getEraserPathBBox(eraserSamples, radius)
  const next: VisitDrawingStroke[] = []

  for (const stroke of strokes) {
    const strokeBBox = getStrokeBBox(stroke)
    if (!bboxesOverlap(strokeBBox, eraserBBox)) {
      next.push(stroke)
      continue
    }

    next.push(...splitStrokeAfterErase(stroke, eraserSamples, radius))
    if (next.length >= MAX_DRAWING_STROKES) break
  }

  return next.slice(0, MAX_DRAWING_STROKES)
}

export function drawingsEqual(
  a: VisitDrawingStroke[],
  b: VisitDrawingStroke[],
): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}
