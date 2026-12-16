import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { deleteOwnAccount } from '../lib/account'
import { useAuth } from '../lib/auth'
import { getDisplayName, getProfile, updateProfile, uploadAvatar } from '../lib/profiles'
import { AVATAR_MAX_LONGEST_EDGE, resizeImageForUpload } from '../lib/resizeImage'
import { usePhotoModerationNotice } from '../hooks/usePhotoModerationNotice'
import { PhotoModerationNotice } from '../components/PhotoModerationNotice'
import { LiveAlert, LiveStatus } from '../components/LiveMessage'

export function EditProfilePage() {
  const { user, loading: authLoading, signOut } = useAuth()
  const navigate = useNavigate()
  const [displayName, setDisplayName] = useState('')
  const [avatarUrl, setAvatarUrl] = useState('')
  const [avatarFile, setAvatarFile] = useState<File | null>(null)
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null)
  const [avatarProcessing, setAvatarProcessing] = useState(false)
  const [bio, setBio] = useState('')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [deleteConfirmText, setDeleteConfirmText] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const { notice: photoModerationNotice, onImageFlagged } = usePhotoModerationNotice()

  useEffect(() => {
    if (authLoading) return
    if (!user) return

    let cancelled = false
    setLoading(true)
    setError(null)

    getProfile(user.id)
      .then((profile) => {
        if (cancelled) return
        setDisplayName(profile?.display_name ?? '')
        setAvatarUrl(profile?.avatar_url ?? '')
        setAvatarPreviewUrl(profile?.avatar_url ?? null)
        setBio(profile?.bio ?? '')
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load profile')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [user, authLoading])

  useEffect(() => {
    if (!avatarFile) return

    const previewUrl = URL.createObjectURL(avatarFile)
    setAvatarPreviewUrl(previewUrl)

    return () => {
      URL.revokeObjectURL(previewUrl)
    }
  }, [avatarFile])

  if (authLoading || loading) {
    return (
      <section className="page edit-profile-page">
        <LiveStatus message="Loading profile…" />
      </section>
    )
  }

  if (!user) {
    return (
      <section className="page edit-profile-page">
        <Link to="/sign-in" className="back-link">
          &larr; Sign in to edit your profile
        </Link>
        <h1>Edit profile</h1>
        <p className="form-help">You need to sign in to edit your profile.</p>
      </section>
    )
  }

  async function handleAvatarChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) {
      setAvatarFile(null)
      setAvatarPreviewUrl(avatarUrl || null)
      return
    }

    setAvatarProcessing(true)
    setError(null)

    try {
      const resized = await resizeImageForUpload(file, {
        maxEdge: AVATAR_MAX_LONGEST_EDGE,
        strictTypes: false,
      })
      setAvatarFile(resized)
    } catch (err) {
      setAvatarFile(null)
      setAvatarPreviewUrl(avatarUrl || null)
      setError(err instanceof Error ? err.message : 'Could not prepare image')
    } finally {
      setAvatarProcessing(false)
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!user) return

    setSubmitting(true)
    setError(null)

    try {
      let nextAvatarUrl = avatarUrl
      if (avatarFile) {
        nextAvatarUrl = await uploadAvatar(user.id, avatarFile, { onImageFlagged })
      }

      await updateProfile(user.id, {
        display_name: displayName,
        avatar_url: nextAvatarUrl,
        bio,
      })
      navigate(`/profile/${user.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleDeleteAccount() {
    if (!user || deleteConfirmText !== 'DELETE') return

    setDeleting(true)
    setDeleteError(null)

    try {
      await deleteOwnAccount(user.id)
      await signOut()
      navigate('/?accountDeleted=1', { replace: true })
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Failed to delete account')
    } finally {
      setDeleting(false)
    }
  }

  const previewInitial = getDisplayName({ display_name: displayName || null }).charAt(0).toUpperCase()

  return (
    <section className="page edit-profile-page">
      <Link to={`/profile/${user.id}`} className="back-link">
        &larr; Back to profile
      </Link>

      <h1>Edit profile</h1>
      <p className="lead">Update how you appear on reviews and comments.</p>

      <form className="stack-form profile-edit-form" onSubmit={handleSubmit}>
        <label className="field">
          <span>Display name</span>
          <input
            type="text"
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            maxLength={80}
            required
            placeholder="How others see you"
          />
        </label>

        <div className="field avatar-upload-field">
          <span>Avatar</span>
          <div className="avatar-upload-preview">
            {avatarPreviewUrl ? (
              <img src={avatarPreviewUrl} alt={`${displayName}'s avatar`} className="profile-avatar" />
            ) : (
              <div className="profile-avatar profile-avatar-placeholder" aria-hidden="true">
                {previewInitial}
              </div>
            )}
          </div>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif"
            disabled={avatarProcessing || submitting}
            onChange={handleAvatarChange}
          />
          {avatarProcessing ? (
            <LiveStatus message="Processing photo…" />
          ) : avatarFile ? (
            <p className="form-help">Ready to upload: {avatarFile.name}</p>
          ) : (
            <p className="form-help">JPEG, PNG, WebP, or GIF up to 5 MB.</p>
          )}
        </div>

        <label className="field">
          <span>Bio</span>
          <textarea
            value={bio}
            onChange={(event) => setBio(event.target.value)}
            rows={4}
            maxLength={500}
            placeholder="A short note about your favorite genres, go-to shops, or current read."
          />
        </label>

        <LiveAlert message={error} />
        <PhotoModerationNotice message={photoModerationNotice} />

        <button
          type="submit"
          className="button"
          disabled={submitting || avatarProcessing || !displayName.trim()}
        >
          {submitting ? 'Saving…' : 'Save profile'}
        </button>
      </form>

      <section className="delete-account-section" aria-labelledby="delete-account-heading">
        <h2 id="delete-account-heading">Delete account</h2>
        <p className="form-help">
          Permanently delete your account. Your past reviews and comments may remain visible as
          &ldquo;Former member&rdquo; content.
        </p>
        <button
          type="button"
          className="button button-destructive"
          onClick={() => {
            setDeleteConfirmText('')
            setDeleteError(null)
            setDeleteDialogOpen(true)
          }}
        >
          Delete account
        </button>
      </section>

      {deleteDialogOpen ? (
        <ConfirmDialog
          title="Delete your account?"
          onClose={() => {
            if (deleting) return
            setDeleteDialogOpen(false)
            setDeleteConfirmText('')
            setDeleteError(null)
          }}
        >
          <form
            className="stack-form delete-account-form"
            onSubmit={(event) => {
              event.preventDefault()
              void handleDeleteAccount()
            }}
          >
            <p className="form-help">
              This cannot be undone. Type <strong>DELETE</strong> to confirm you want to permanently
              delete your account.
            </p>

            <label className="field">
              <span>Type DELETE to confirm</span>
              <input
                type="text"
                value={deleteConfirmText}
                onChange={(event) => setDeleteConfirmText(event.target.value)}
                autoComplete="off"
                disabled={deleting}
              />
            </label>

            <LiveAlert message={deleteError} />

            <div className="form-actions">
              <button
                type="submit"
                className="button button-destructive"
                disabled={deleting || deleteConfirmText !== 'DELETE'}
              >
                {deleting ? 'Deleting…' : 'Delete my account'}
              </button>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => {
                  if (deleting) return
                  setDeleteDialogOpen(false)
                  setDeleteConfirmText('')
                  setDeleteError(null)
                }}
                disabled={deleting}
              >
                Cancel
              </button>
            </div>
          </form>
        </ConfirmDialog>
      ) : null}
    </section>
  )
}
