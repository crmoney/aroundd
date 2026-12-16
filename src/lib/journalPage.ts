import {
  DRAWING_DISPLAY_PADDING,
  DRAWING_WIDTH,
  getDrawingMaxY,
  JOURNAL_MIN_HEIGHT,
  type VisitDrawingStroke,
} from './visitDrawing'

export const JOURNAL_PAGE_WIDTH = DRAWING_WIDTH
export const JOURNAL_LINE_HEIGHT = 44
export const JOURNAL_FONT_SIZE = 26
export const JOURNAL_TRAILING_LINES = 4
export const JOURNAL_DISPLAY_TRAILING_LINES = 2

const JOURNAL_FONT =
  '500 26px "Fraunces Variable", "Fraunces", Georgia, "Times New Roman", serif'

let measureCanvas: HTMLCanvasElement | null = null

function estimateJournalTextLines(journal: string): number {
  if (!journal) return 0

  const charsPerLine = Math.max(
    8,
    Math.floor(JOURNAL_PAGE_WIDTH / (JOURNAL_FONT_SIZE * 0.52)),
  )
  let totalLines = 0

  for (const paragraph of journal.split('\n')) {
    if (!paragraph) {
      totalLines += 1
      continue
    }
    totalLines += Math.max(1, Math.ceil(paragraph.length / charsPerLine))
  }

  return totalLines
}

export function countJournalTextLines(journal: string): number {
  if (!journal) return 0

  if (typeof document === 'undefined') {
    return estimateJournalTextLines(journal)
  }

  if (!measureCanvas) {
    measureCanvas = document.createElement('canvas')
  }

  const context = measureCanvas.getContext('2d')
  if (!context) {
    return estimateJournalTextLines(journal)
  }

  context.font = JOURNAL_FONT

  let totalLines = 0

  for (const paragraph of journal.split('\n')) {
    if (!paragraph) {
      totalLines += 1
      continue
    }

    const words = paragraph.split(/(\s+)/)
    let line = ''
    let lines = 0

    for (const word of words) {
      const candidate = line + word
      if (context.measureText(candidate).width > JOURNAL_PAGE_WIDTH && line.trim()) {
        lines += 1
        line = word.trimStart()
      } else {
        line = candidate
      }
    }

    if (line.trim() || lines === 0) {
      lines += 1
    }

    totalLines += lines
  }

  return totalLines
}

export function measureJournalTextHeight(journal: string): number {
  return countJournalTextLines(journal) * JOURNAL_LINE_HEIGHT
}

export function computeJournalPageHeight(
  journal: string,
  strokes: VisitDrawingStroke[],
  storedHeight?: number | null,
): number {
  const textHeight = measureJournalTextHeight(journal)
  const textNeed = textHeight + JOURNAL_TRAILING_LINES * JOURNAL_LINE_HEIGHT
  const strokeMaxY = getDrawingMaxY(strokes)
  const strokeNeed = strokeMaxY > 0 ? strokeMaxY + DRAWING_DISPLAY_PADDING : 0
  const contentNeed = Math.max(textNeed, strokeNeed)

  return Math.max(JOURNAL_MIN_HEIGHT, contentNeed, storedHeight ?? 0)
}

export function getDisplayPageHeight(
  pageHeight: number,
  journal: string,
  strokes: VisitDrawingStroke[],
): number {
  const textHeight = measureJournalTextHeight(journal)
  const strokeMaxY = getDrawingMaxY(strokes)
  const contentBottom = Math.max(textHeight, strokeMaxY)

  if (contentBottom <= 0) {
    return JOURNAL_MIN_HEIGHT
  }

  const trimmed = contentBottom + JOURNAL_DISPLAY_TRAILING_LINES * JOURNAL_LINE_HEIGHT
  return Math.min(pageHeight, Math.max(JOURNAL_MIN_HEIGHT, trimmed))
}

export function resolveJournalForSave(input: {
  journal: string
  loadedJournal: string
  journalExplicitlyCleared: boolean
}): string | null {
  const trimmed = input.journal.trim()
  const loadedTrimmed = input.loadedJournal.trim()

  if (trimmed) return trimmed
  if (loadedTrimmed && !input.journalExplicitlyCleared) return loadedTrimmed
  return null
}
