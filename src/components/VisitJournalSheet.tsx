import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { countJournalTextLines } from '../lib/journalPage'
import { DrawingToolbar, type DrawMode } from './DrawingToolbar'
import {
  ALLOWED_DRAWING_INKS,
  clientToDrawingCoords,
  DRAWING_WIDTH,
  drawingsEqual,
  ERASER_RADIUS,
  eraseStrokesAlongPath,
  getCachedStrokeSvgPath,
  getStrokeSvgPath,
  MAX_DRAWING_STROKES,
  type DrawingInk,
  type DrawingPoint,
  type DrawingTool,
  type VisitDrawingStroke,
} from '../lib/visitDrawing'

export type VisitJournalSheetMode = 'read' | 'type' | 'draw'

type VisitJournalSheetProps = {
  mode: VisitJournalSheetMode
  journal: string
  strokes: VisitDrawingStroke[]
  pageHeight: number
  displayHeight?: number
  placeholder?: string
  journalMaxLength?: number
  onJournalChange?: (value: string) => void
  onStrokesChange?: (strokes: VisitDrawingStroke[]) => void
  onSwitchToType?: () => void
}

type ActivePointer = {
  x: number
  y: number
}

const DEFAULT_INK: DrawingInk = ALLOWED_DRAWING_INKS[0]
const FINGER_PRESSURE = 50

function resolveTextLineCount(
  journal: string,
  mode: VisitJournalSheetMode,
  placeholder?: string,
): number {
  const contentLines = countJournalTextLines(journal)
  if (contentLines > 0) return contentLines
  if (mode === 'type') return 1
  if (mode === 'read' && placeholder) return 1
  return 0
}

const MemoizedStrokePath = memo(function MemoizedStrokePath({
  stroke,
  path,
}: {
  stroke: VisitDrawingStroke
  path: string
}) {
  return (
    <path
      d={path}
      fill={stroke.c}
      fillOpacity={stroke.t === 'marker' ? 0.85 : 1}
    />
  )
})

function pointerPressure(event: ReactPointerEvent<SVGSVGElement>): number {
  if (event.pointerType === 'pen' && event.pressure > 0) {
    return Math.round(Math.max(0, Math.min(100, event.pressure * 100)))
  }
  return FINGER_PRESSURE
}

export function VisitJournalSheet({
  mode,
  journal,
  strokes,
  pageHeight,
  displayHeight,
  placeholder,
  journalMaxLength,
  onJournalChange,
  onStrokesChange,
  onSwitchToType,
}: VisitJournalSheetProps) {
  const areaRef = useRef<HTMLDivElement>(null)
  const pointersRef = useRef<Map<number, ActivePointer>>(new Map())
  const scrollAnchorRef = useRef<{ x: number; y: number } | null>(null)
  const strokesRef = useRef(strokes)
  const eraserSamplesRef = useRef<DrawingPoint[]>([])
  const eraserDraggingRef = useRef(false)
  const cancelCurrentStrokeRef = useRef<() => void>(() => {})
  const currentStrokeRef = useRef<VisitDrawingStroke | null>(null)
  const rafRef = useRef<number | null>(null)

  const [tool, setTool] = useState<DrawMode>('pen')
  const [ink, setInk] = useState<DrawingInk>(DEFAULT_INK)
  const [undoStack, setUndoStack] = useState<VisitDrawingStroke[][]>([])
  const [redoStack, setRedoStack] = useState<VisitDrawingStroke[][]>([])
  const [previewStroke, setPreviewStroke] = useState<VisitDrawingStroke | null>(null)
  const [scrollMode, setScrollMode] = useState(false)
  const [isTouchDevice, setIsTouchDevice] = useState(false)
  const [eraserPreview, setEraserPreview] = useState<DrawingPoint | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)

  const visibleHeight = displayHeight ?? pageHeight
  const canDraw = mode === 'draw' && Boolean(onStrokesChange)
  const showInkLayer = strokes.length > 0 || previewStroke || canDraw

  useEffect(() => {
    strokesRef.current = strokes
  }, [strokes])

  useEffect(() => {
    setIsTouchDevice(window.matchMedia('(pointer: coarse)').matches)
  }, [])

  useEffect(() => {
    return () => {
      if (rafRef.current != null) {
        cancelAnimationFrame(rafRef.current)
      }
    }
  }, [])

  const commitStrokes = useCallback(
    (next: VisitDrawingStroke[]) => {
      if (!onStrokesChange) return
      setUndoStack((stack) => [...stack, strokesRef.current])
      setRedoStack([])
      onStrokesChange(next)
    },
    [onStrokesChange],
  )

  const handleUndo = useCallback(() => {
    if (!onStrokesChange || undoStack.length === 0) return
    const previous = undoStack[undoStack.length - 1]
    setUndoStack((stack) => stack.slice(0, -1))
    setRedoStack((stack) => [...stack, strokes])
    onStrokesChange(previous)
  }, [onStrokesChange, strokes, undoStack])

  const handleRedo = useCallback(() => {
    if (!onStrokesChange || redoStack.length === 0) return
    const next = redoStack[redoStack.length - 1]
    setRedoStack((stack) => stack.slice(0, -1))
    setUndoStack((stack) => [...stack, strokes])
    onStrokesChange(next)
  }, [onStrokesChange, redoStack, strokes])

  const cancelCurrentStroke = useCallback(() => {
    currentStrokeRef.current = null
    setPreviewStroke(null)
  }, [])

  const resetEraserDrag = useCallback(() => {
    eraserDraggingRef.current = false
    eraserSamplesRef.current = []
    setEraserPreview(null)
  }, [])

  cancelCurrentStrokeRef.current = () => {
    cancelCurrentStroke()
    resetEraserDrag()
  }

  const getDrawingPoint = useCallback(
    (clientX: number, clientY: number): DrawingPoint | null => {
      if (!areaRef.current) return null
      return clientToDrawingCoords(areaRef.current, clientX, clientY, pageHeight)
    },
    [pageHeight],
  )

  const scheduleFrame = useCallback((update: () => void) => {
    if (rafRef.current != null) return
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null
      update()
    })
  }, [])

  useEffect(() => {
    const area = areaRef.current
    if (!area || !canDraw) return

    function handleTouchStart(event: TouchEvent) {
      if (event.touches.length === 1) {
        event.preventDefault()
        return
      }

      if (event.touches.length === 2) {
        event.preventDefault()
        cancelCurrentStrokeRef.current()
        setScrollMode(true)
        const first = event.touches[0]
        const second = event.touches[1]
        scrollAnchorRef.current = {
          x: (first.clientX + second.clientX) / 2,
          y: (first.clientY + second.clientY) / 2,
        }
      }
    }

    function handleTouchMove(event: TouchEvent) {
      if (event.touches.length === 1) {
        event.preventDefault()
        return
      }

      if (event.touches.length === 2) {
        event.preventDefault()
        cancelCurrentStrokeRef.current()
        const first = event.touches[0]
        const second = event.touches[1]
        const midpoint = {
          x: (first.clientX + second.clientX) / 2,
          y: (first.clientY + second.clientY) / 2,
        }
        const anchor = scrollAnchorRef.current ?? midpoint
        window.scrollBy({
          top: anchor.y - midpoint.y,
          left: anchor.x - midpoint.x,
        })
        scrollAnchorRef.current = midpoint
      }
    }

    area.addEventListener('touchstart', handleTouchStart, { passive: false })
    area.addEventListener('touchmove', handleTouchMove, { passive: false })

    return () => {
      area.removeEventListener('touchstart', handleTouchStart)
      area.removeEventListener('touchmove', handleTouchMove)
    }
  }, [canDraw])

  const handlePointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!canDraw || !areaRef.current) return

    pointersRef.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    })

    if (pointersRef.current.size >= 2) {
      cancelCurrentStroke()
      resetEraserDrag()
      setScrollMode(true)
      const entries = [...pointersRef.current.values()]
      scrollAnchorRef.current = {
        x: (entries[0].x + entries[1].x) / 2,
        y: (entries[0].y + entries[1].y) / 2,
      }
      return
    }

    setScrollMode(false)
    event.currentTarget.setPointerCapture(event.pointerId)

    const point = getDrawingPoint(event.clientX, event.clientY)
    if (!point) return

    const pressure = pointerPressure(event)

    if (tool === 'eraser') {
      eraserDraggingRef.current = true
      eraserSamplesRef.current = [point]
      setEraserPreview(point)
      return
    }

    if (strokesRef.current.length >= MAX_DRAWING_STROKES) return

    const nextStroke: VisitDrawingStroke = {
      c: ink,
      t: tool as DrawingTool,
      p: [point.x, point.y, pressure],
    }
    currentStrokeRef.current = nextStroke
    setPreviewStroke(nextStroke)
  }

  const handlePointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!canDraw || !areaRef.current) return

    const previous = pointersRef.current.get(event.pointerId)
    if (previous) {
      pointersRef.current.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      })
    }

    if (scrollMode && pointersRef.current.size >= 2) {
      const entries = [...pointersRef.current.values()]
      const midpoint = {
        x: (entries[0].x + entries[1].x) / 2,
        y: (entries[0].y + entries[1].y) / 2,
      }
      const anchor = scrollAnchorRef.current ?? midpoint
      window.scrollBy({
        top: anchor.y - midpoint.y,
        left: anchor.x - midpoint.x,
      })
      scrollAnchorRef.current = midpoint
      return
    }

    const point = getDrawingPoint(event.clientX, event.clientY)
    if (!point) return

    const pressure = pointerPressure(event)

    if (tool === 'eraser') {
      if (!eraserDraggingRef.current) return
      const samples = eraserSamplesRef.current
      const last = samples[samples.length - 1]
      if (!last || last.x !== point.x || last.y !== point.y) {
        eraserSamplesRef.current = [...samples, point]
      }
      scheduleFrame(() => setEraserPreview(point))
      return
    }

    const activeStroke = currentStrokeRef.current
    if (!activeStroke) return

    const nextStroke: VisitDrawingStroke = {
      ...activeStroke,
      p: [...activeStroke.p, point.x, point.y, pressure],
    }
    currentStrokeRef.current = nextStroke
    scheduleFrame(() => setPreviewStroke(nextStroke))
  }

  const commitEraserDrag = useCallback(() => {
    if (!eraserDraggingRef.current || eraserSamplesRef.current.length === 0) {
      resetEraserDrag()
      return
    }

    const next = eraseStrokesAlongPath(
      strokesRef.current,
      eraserSamplesRef.current,
      ERASER_RADIUS,
    )

    if (!drawingsEqual(next, strokesRef.current)) {
      commitStrokes(next)
    }

    resetEraserDrag()
  }, [commitStrokes, resetEraserDrag])

  const releasePointer = (event: ReactPointerEvent<SVGSVGElement>) => {
    pointersRef.current.delete(event.pointerId)

    if (pointersRef.current.size < 2) {
      setScrollMode(false)
      scrollAnchorRef.current = null
    }

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  const handlePointerUp = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!canDraw) return

    releasePointer(event)

    if (tool === 'eraser') {
      commitEraserDrag()
      return
    }

    const activeStroke = currentStrokeRef.current
    if (activeStroke && activeStroke.p.length >= 6) {
      commitStrokes([...strokesRef.current, activeStroke])
    }

    cancelCurrentStroke()
  }

  const handlePointerCancel = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!canDraw) return

    releasePointer(event)
    cancelCurrentStroke()
    resetEraserDrag()
  }

  const handleClear = () => {
    if (strokes.length === 0) {
      setConfirmClear(false)
      return
    }
    commitStrokes([])
    setConfirmClear(false)
  }

  const toolbarProps = {
    tool,
    ink,
    undoDisabled: undoStack.length === 0,
    redoDisabled: redoStack.length === 0,
    onUndo: handleUndo,
    onRedo: handleRedo,
    onToolChange: setTool,
    onInkChange: setInk,
    onSwitchToType,
  }

  const previewPath = previewStroke ? getStrokeSvgPath(previewStroke) : ''
  const textLineCount = useMemo(
    () => resolveTextLineCount(journal, mode, placeholder),
    [journal, mode, placeholder],
  )
  const pageStyle = {
    '--journal-page-height': visibleHeight,
    '--journal-page-full-height': pageHeight,
    '--journal-text-lines': textLineCount,
  } as CSSProperties
  const textBlockStyle = {
    '--journal-text-lines': textLineCount,
  } as CSSProperties

  return (
    <div className="visit-journal-block">
      {canDraw ? (
        <DrawingToolbar
          className="visit-drawing-toolbar visit-drawing-toolbar-desktop"
          {...toolbarProps}
        />
      ) : null}

      <div className="journal-page-container">
        <div
          ref={areaRef}
          className={`journal-page journal-page--${mode}`}
          style={pageStyle}
        >
          {mode === 'type' ? (
            <textarea
              className="journal-page-lined-text journal-page-textarea"
              style={textBlockStyle}
              value={journal}
              maxLength={journalMaxLength}
              placeholder={placeholder}
              onChange={(event) => onJournalChange?.(event.target.value)}
            />
          ) : mode === 'read' ? (
            journal.trim() ? (
              <p className="journal-page-lined-text journal-page-text-display" style={textBlockStyle}>
                {journal}
              </p>
            ) : placeholder ? (
              <p className="journal-page-lined-text journal-page-text-prompt" style={textBlockStyle}>
                {placeholder}
              </p>
            ) : null
          ) : journal.trim() ? (
            <p
              className="journal-page-lined-text journal-page-text-display journal-page-text-readonly"
              style={textBlockStyle}
            >
              {journal}
            </p>
          ) : null}

          <div
            className="journal-page-paper-fill"
            style={textBlockStyle}
            aria-hidden="true"
          />

          {showInkLayer ? (
            <svg
              viewBox={`0 0 ${DRAWING_WIDTH} ${pageHeight}`}
              preserveAspectRatio="xMidYMin meet"
              className="journal-page-ink"
              aria-hidden={mode !== 'draw'}
              onPointerDown={canDraw ? handlePointerDown : undefined}
              onPointerMove={canDraw ? handlePointerMove : undefined}
              onPointerUp={canDraw ? handlePointerUp : undefined}
              onPointerCancel={canDraw ? handlePointerCancel : undefined}
            >
              {strokes.map((stroke, index) => {
                const path = getCachedStrokeSvgPath(stroke)
                if (!path) return null
                return (
                  <MemoizedStrokePath
                    key={`${index}-${stroke.c}-${stroke.p.length}`}
                    stroke={stroke}
                    path={path}
                  />
                )
              })}
              {previewPath ? (
                <path
                  d={previewPath}
                  fill={previewStroke?.c ?? ink}
                  fillOpacity={previewStroke?.t === 'marker' ? 0.85 : 1}
                />
              ) : null}
              {eraserPreview && tool === 'eraser' ? (
                <circle
                  cx={eraserPreview.x}
                  cy={eraserPreview.y}
                  r={ERASER_RADIUS}
                  fill="rgba(29, 43, 48, 0.08)"
                  stroke="rgba(29, 43, 48, 0.18)"
                  strokeWidth={1}
                  pointerEvents="none"
                />
              ) : null}
            </svg>
          ) : null}
        </div>
      </div>

      {canDraw ? (
        <>
          <DrawingToolbar
            className="visit-drawing-toolbar visit-drawing-toolbar-mobile"
            {...toolbarProps}
          />
          {isTouchDevice ? (
            <p className="visit-drawing-touch-hint">One finger draws. Two fingers scroll.</p>
          ) : null}
          <div className="visit-drawing-clear-wrap">
            {confirmClear ? (
              <div className="visit-drawing-clear-confirm">
                <p>Clear the whole drawing?</p>
                <div className="visit-drawing-clear-confirm-actions">
                  <button
                    type="button"
                    className="visit-drawing-clear-confirm-button"
                    onClick={handleClear}
                  >
                    Clear page
                  </button>
                  <button
                    type="button"
                    className="visit-drawing-clear-cancel"
                    onClick={() => setConfirmClear(false)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="text-button visit-drawing-clear-button"
                onClick={() => setConfirmClear(true)}
              >
                Clear page
              </button>
            )}
          </div>
        </>
      ) : null}
    </div>
  )
}
