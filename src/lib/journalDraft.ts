import type { VisitDrawingStroke } from './visitDrawing'

export type VisitWriteMode = 'type' | 'draw'

export type VisitJournalDraft = {
  journal: string
  bestFind: string
  promptIndex: number
  writeMode?: VisitWriteMode
  drawingStrokes?: VisitDrawingStroke[]
}

function draftKey(visitId: string): string {
  return `attyc_visit_journal_draft_${visitId}`
}

export function loadVisitJournalDraft(visitId: string): VisitJournalDraft | null {
  try {
    const raw = localStorage.getItem(draftKey(visitId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as VisitJournalDraft
    if (typeof parsed.journal !== 'string' || typeof parsed.bestFind !== 'string') {
      return null
    }
    return {
      journal: parsed.journal,
      bestFind: parsed.bestFind,
      promptIndex: typeof parsed.promptIndex === 'number' ? parsed.promptIndex : 0,
      writeMode: parsed.writeMode === 'draw' ? 'draw' : 'type',
      drawingStrokes: Array.isArray(parsed.drawingStrokes)
        ? parsed.drawingStrokes
        : undefined,
    }
  } catch {
    return null
  }
}

export function saveVisitJournalDraft(visitId: string, draft: VisitJournalDraft): void {
  try {
    localStorage.setItem(draftKey(visitId), JSON.stringify(draft))
  } catch {
    // Quota or privacy mode — ignore draft persistence failures.
  }
}

export function clearVisitJournalDraft(visitId: string): void {
  try {
    localStorage.removeItem(draftKey(visitId))
  } catch {
    // Ignore cleanup failures.
  }
}
