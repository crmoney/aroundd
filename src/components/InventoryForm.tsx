import type { PlaceDetails } from '../lib/googlePlaces'
import { formatShopAddress } from '../lib/shopAddress'
import { shopHoursLines } from '../lib/shopHours'
import type { ManualShopDraft } from './ManualShopForm'
import { INVENTORY_OPTIONS, type ShopInventory } from '../types/database'
import { LiveAlert } from './LiveMessage'

type InventoryFormProps = {
  shopPreview: PlaceDetails | ManualShopDraft
  isManual: boolean
  submitting: boolean
  error: string | null
  onSubmit: (inventory: ShopInventory) => void
  onBack: () => void
}

export function InventoryForm({
  shopPreview,
  isManual,
  submitting,
  error,
  onSubmit,
  onBack,
}: InventoryFormProps) {
  const name = shopPreview.name
  const address =
    'city' in shopPreview
      ? formatShopAddress({
          address: shopPreview.address,
          city: shopPreview.city,
          state: shopPreview.state,
        })
      : shopPreview.address
  const photoUrl = 'photoUrl' in shopPreview ? shopPreview.photoUrl : null
  const hoursLines =
    'hours' in shopPreview && shopPreview.hours
      ? shopHoursLines(shopPreview.hours)
      : []

  return (
    <form
      className="stack-form"
      onSubmit={(event) => {
        event.preventDefault()
        const formData = new FormData(event.currentTarget)
        const inventory = formData.get('inventory') as ShopInventory
        onSubmit(inventory)
      }}
    >
      <h2>What do they sell?</h2>

      <div className="shop-preview-card">
        {photoUrl ? (
          <img src={photoUrl} alt="" className="shop-preview-photo" />
        ) : isManual && 'photoFile' in shopPreview ? (
          <img
            src={URL.createObjectURL(shopPreview.photoFile)}
            alt=""
            className="shop-preview-photo"
          />
        ) : (
          <div className="shop-preview-photo shop-preview-photo-placeholder">
            No photo
          </div>
        )}
        <div>
          <h3>{name}</h3>
          <p>{address}</p>
          {'phone' in shopPreview && shopPreview.phone ? (
            <p>{shopPreview.phone}</p>
          ) : null}
          {hoursLines.length ? (
            <ul className="hours-list">
              {hoursLines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>

      <fieldset className="fieldset">
        <legend>What do they sell?</legend>
        <div className="shop-type-options">
          {INVENTORY_OPTIONS.map((option) => (
            <label key={option.value} className="shop-type-option">
              <input
                type="radio"
                name="inventory"
                value={option.value}
                defaultChecked={option.value === 'used'}
                required
              />
              <span>{option.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <LiveAlert message={error} />

      <div className="form-actions">
        <button type="button" className="button button-secondary" onClick={onBack}>
          Back
        </button>
        <button type="submit" className="button" disabled={submitting}>
          {submitting ? 'Creating shop…' : 'Create shop & add review'}
        </button>
      </div>
    </form>
  )
}
