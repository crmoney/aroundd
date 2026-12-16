import {
  ALLOWED_DRAWING_INKS,
  type DrawingInk,
  type DrawingTool,
} from '../lib/visitDrawing'

type DrawMode = DrawingTool | 'eraser'

function IconUndo() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M9 7H4v5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M4 12a8 8 0 1 1 2.3 5.7"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  )
}

function IconRedo() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M15 7h5v5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M20 12a8 8 0 1 0-2.3 5.7"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  )
}

function IconPen() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 20l4-1 9-9-3-3-9 9-1 4z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M13 5l3 3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

function IconMarker() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M5 18l8-8 3 3-8 8H5v-3z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M14 7l3 3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

function IconEraser() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M15 5l4 4-9 9H6v-4l9-9z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M5 19h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

function IconText() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M6 5h12M12 5v14M8 19h8"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  )
}

export type DrawingToolbarProps = {
  className: string
  tool: DrawMode
  ink: DrawingInk
  undoDisabled: boolean
  redoDisabled: boolean
  onUndo: () => void
  onRedo: () => void
  onToolChange: (tool: DrawMode) => void
  onInkChange: (ink: DrawingInk) => void
  onSwitchToType?: () => void
}

export function DrawingToolbar({
  className,
  tool,
  ink,
  undoDisabled,
  redoDisabled,
  onUndo,
  onRedo,
  onToolChange,
  onInkChange,
  onSwitchToType,
}: DrawingToolbarProps) {
  return (
    <div className={className} role="toolbar" aria-label="Drawing tools">
      <div className="visit-drawing-toolbar-row visit-drawing-toolbar-tools">
        <button
          type="button"
          className="visit-drawing-icon-button"
          aria-label="Undo"
          disabled={undoDisabled}
          onClick={onUndo}
        >
          <IconUndo />
        </button>
        <button
          type="button"
          className="visit-drawing-icon-button"
          aria-label="Redo"
          disabled={redoDisabled}
          onClick={onRedo}
        >
          <IconRedo />
        </button>
        <button
          type="button"
          className={
            tool === 'pen'
              ? 'visit-drawing-icon-button visit-drawing-tool-active'
              : 'visit-drawing-icon-button'
          }
          aria-label="Pen"
          aria-pressed={tool === 'pen'}
          onClick={() => onToolChange('pen')}
        >
          <IconPen />
        </button>
        <button
          type="button"
          className={
            tool === 'marker'
              ? 'visit-drawing-icon-button visit-drawing-tool-active'
              : 'visit-drawing-icon-button'
          }
          aria-label="Marker"
          aria-pressed={tool === 'marker'}
          onClick={() => onToolChange('marker')}
        >
          <IconMarker />
        </button>
        <button
          type="button"
          className={
            tool === 'eraser'
              ? 'visit-drawing-icon-button visit-drawing-tool-active'
              : 'visit-drawing-icon-button'
          }
          aria-label="Eraser"
          aria-pressed={tool === 'eraser'}
          onClick={() => onToolChange('eraser')}
        >
          <IconEraser />
        </button>
        {onSwitchToType ? (
          <button
            type="button"
            className="visit-drawing-icon-button"
            aria-label="Type"
            onClick={onSwitchToType}
          >
            <IconText />
          </button>
        ) : null}
      </div>

      <div
        className="visit-drawing-toolbar-row visit-drawing-toolbar-inks"
        role="group"
        aria-label="Ink color"
      >
        {ALLOWED_DRAWING_INKS.map((color) => (
          <button
            key={color}
            type="button"
            className={
              ink === color && tool !== 'eraser'
                ? 'visit-drawing-ink-swatch visit-drawing-ink-swatch-active'
                : 'visit-drawing-ink-swatch'
            }
            aria-label={`Ink ${color}`}
            aria-pressed={ink === color && tool !== 'eraser'}
            style={{ backgroundColor: color }}
            onClick={() => {
              onInkChange(color)
              if (tool === 'eraser') onToolChange('pen')
            }}
          />
        ))}
      </div>
    </div>
  )
}

export type { DrawMode }
