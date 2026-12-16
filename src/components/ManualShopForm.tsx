import { useEffect, useState } from 'react'
import { resizeImageForUpload } from '../lib/resizeImage'
import { LiveAlert, LiveStatus } from './LiveMessage'

export type ManualShopDraft = {
  name: string
  address: string
  photoFile: File
}

type ManualShopFormProps = {
  onSubmit: (draft: ManualShopDraft) => void
  onBack: () => void
}

export function ManualShopForm({ onSubmit, onBack }: ManualShopFormProps) {
  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [photoProcessing, setPhotoProcessing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!photoFile) {
      setPreviewUrl(null)
      return
    }

    const url = URL.createObjectURL(photoFile)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [photoFile])

  const canSubmit = Boolean(name.trim() && address.trim() && photoFile && !photoProcessing)

  async function handlePhotoChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) {
      setPhotoFile(null)
      return
    }

    setPhotoProcessing(true)
    setError(null)

    try {
      const resized = await resizeImageForUpload(file)
      setPhotoFile(resized)
    } catch (err) {
      setPhotoFile(null)
      event.target.value = ''
      setError(err instanceof Error ? err.message : 'Failed to process photo')
    } finally {
      setPhotoProcessing(false)
    }
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault()

    if (!photoFile) {
      setError('Please upload a photo of the shop.')
      return
    }

    onSubmit({ name: name.trim(), address: address.trim(), photoFile })
  }

  return (
    <form className="stack-form" onSubmit={handleSubmit}>
      <h2>Add shop manually</h2>
      <p className="form-help">
        If the shop isn&apos;t in Google&apos;s database, enter the details below.
      </p>

      <label className="field">
        <span>Shop name</span>
        <input
          type="text"
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </label>

      <label className="field">
        <span>Address</span>
        <input
          type="text"
          required
          value={address}
          onChange={(event) => setAddress(event.target.value)}
        />
      </label>

      <label className="field">
        <span>Photo</span>
        {previewUrl ? (
          <img
            src={previewUrl}
            alt="Selected shop photo preview"
            className="review-form-existing-photo"
            loading="lazy"
          />
        ) : null}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          required={!photoFile}
          disabled={photoProcessing}
          onChange={(event) => void handlePhotoChange(event)}
        />
        {photoProcessing ? <LiveStatus message="Processing photo…" /> : null}
      </label>

      <LiveAlert message={error} />

      <div className="form-actions">
        <button type="button" className="button button-secondary" onClick={onBack}>
          Back to search
        </button>
        <button type="submit" className="button" disabled={!canSubmit}>
          Continue
        </button>
      </div>
    </form>
  )
}
