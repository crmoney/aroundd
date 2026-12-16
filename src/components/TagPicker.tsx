import type { Tag } from '../types/database'

type TagPickerProps = {
  tags: Tag[]
  selectedIds: string[]
  onChange: (selectedIds: string[]) => void
}

export function TagPicker({ tags, selectedIds, onChange }: TagPickerProps) {
  function toggleTag(tagId: string) {
    if (selectedIds.includes(tagId)) {
      onChange(selectedIds.filter((id) => id !== tagId))
      return
    }
    onChange([...selectedIds, tagId])
  }

  if (tags.length === 0) {
    return <p className="form-help">No tags available for this shop type yet.</p>
  }

  return (
    <div className="tag-picker">
      {tags.map((tag) => {
        const selected = selectedIds.includes(tag.id)
        return (
          <button
            key={tag.id}
            type="button"
            className={selected ? 'tag-chip tag-chip-selected' : 'tag-chip'}
            aria-pressed={selected}
            onClick={() => toggleTag(tag.id)}
          >
            {tag.label}
          </button>
        )
      })}
    </div>
  )
}
