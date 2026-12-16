export type ShopType =
  | 'bookstore'
  | 'record_store'
  | 'books_records'
  | 'clothing'
  | 'home_goods'
  | 'kids'
  | 'books_media'
  | 'general_mixed'
  | 'flea_market'
  | 'antique_mall'

export const SHOP_TYPE_LABELS: Record<ShopType, string> = {
  bookstore: 'Bookstore',
  record_store: 'Record store',
  books_records: 'Books & records',
  clothing: 'Clothing',
  home_goods: 'Home goods',
  kids: 'Kids',
  books_media: 'Books & media',
  general_mixed: 'General / mixed',
  flea_market: 'Flea market',
  antique_mall: 'Antique mall',
}

export const SHOP_TYPE_OPTIONS: { value: ShopType; label: string }[] = [
  { value: 'bookstore', label: SHOP_TYPE_LABELS.bookstore },
  { value: 'record_store', label: SHOP_TYPE_LABELS.record_store },
  { value: 'books_records', label: SHOP_TYPE_LABELS.books_records },
]

export type ShopInventory = 'new' | 'used' | 'new_used'

export const INVENTORY_OPTIONS: { value: ShopInventory; label: string }[] = [
  { value: 'new', label: 'New' },
  { value: 'used', label: 'Used' },
  { value: 'new_used', label: 'New & used' },
]

export const INVENTORY_LABELS: Record<ShopInventory, string> = {
  new: 'New',
  used: 'Used',
  new_used: 'New & used',
}

export type InventoryFilter = 'new' | 'used'

export type Shop = {
  id: string
  name: string
  address: string
  lat: number | null
  lng: number | null
  city: string | null
  state: string | null
  phone: string | null
  email: string | null
  hours: string | null
  google_place_id: string | null
  shop_type: ShopType
  inventory: ShopInventory | null
  specialties: string[]
  google_photo_url: string | null
  photo_credit: string | null
  website: string | null
  created_by: string | null
  is_closed: boolean
  closed_at: string | null
  is_archived: boolean
}

export type Tag = {
  id: string
  label: string
  shop_type: ShopType
}

export type Review = {
  id: string
  shop_id: string
  user_id: string | null
  selection: number
  atmosphere: number
  pricing: number
  staff: number
  note: string | null
  photo_path: string | null
  created_at: string
  is_removed: boolean
}

export type ShopReviewStats = {
  shop_id: string
  review_count: number
  avg_selection: number
  avg_atmosphere: number
  avg_pricing: number
  avg_staff: number
  overall_avg: number
  latest_photo_path: string | null
}

export type ReviewInput = {
  selection: number
  atmosphere: number
  pricing: number
  staff: number
  note: string
  tagIds: string[]
  photoFile: File | null
  removePhoto: boolean
}

export type NewShopInput = {
  name: string
  address: string
  lat: number | null
  lng: number | null
  city: string | null
  state: string | null
  phone: string | null
  hours: string | null
  google_place_id: string | null
  shop_type: ShopType
  inventory: ShopInventory
  google_photo_url: string | null
  website: string | null
  created_by: string | null
}

export type Profile = {
  id: string
  display_name: string | null
  avatar_url: string | null
  bio: string | null
  created_at: string
  updated_at: string
}

export type ProfileUpdateInput = {
  display_name: string
  avatar_url: string
  bio: string
}

export type ShopComment = {
  id: string
  shop_id: string
  user_id: string | null
  parent_id: string | null
  body: string
  resolved: boolean
  created_at: string
  is_removed: boolean
}

export type ContentReportType = 'review' | 'comment' | 'feed_post' | 'feed_post_comment'

export type ContentReportStatus = 'pending' | 'dismissed' | 'removed'

export type ContentReport = {
  id: string
  content_type: ContentReportType
  content_id: string
  shop_id: string | null
  reported_by: string
  reason: string | null
  status: ContentReportStatus
  created_at: string
  reviewed_by: string | null
  reviewed_at: string | null
}

export type PendingContentReport = ContentReport & {
  shop_name: string
  content_preview: string
  review_photo_url: string | null
  reporter_display_name: string | null
}

export type ShopClosureReportStatus = 'pending' | 'confirmed' | 'dismissed'

export type ShopClosureReport = {
  id: string
  shop_id: string
  reported_by: string
  reason: string | null
  status: ShopClosureReportStatus
  created_at: string
  reviewed_by: string | null
  reviewed_at: string | null
}

export type PendingClosureReport = ShopClosureReport & {
  shop_name: string
  shop_address: string
}

export type NotificationType = 'comment_reply' | 'followed_user_post' | 'feed_post_comment_reply'

export type Notification = {
  id: string
  user_id: string
  type: NotificationType
  read: boolean
  created_at: string
  shop_id: string | null
  actor_id: string | null
  comment_id: string | null
  parent_comment_id: string | null
  feed_post_id: string | null
}

export type NotificationDisplay = Notification & {
  actor_display_name: string
}

export type Follow = {
  follower_id: string
  followed_id: string
  created_at: string
}

export type FeedPost = {
  id: string
  user_id: string
  shop_id: string | null
  photo_url: string | null
  price: number | null
  body: string
  created_at: string
  is_removed: boolean
}

export type FeedPostComment = {
  id: string
  feed_post_id: string
  user_id: string
  body: string
  created_at: string
  is_removed: boolean
}

export type FlaggedImageSourceType =
  | 'shop_photo'
  | 'review_photo'
  | 'feed_post_photo'
  | 'avatar'

export type FlaggedImageStatus = 'pending' | 'approved' | 'removed'

export type FlaggedImage = {
  id: string
  image_url: string
  source_type: FlaggedImageSourceType
  source_id: string
  uploaded_by: string | null
  safe_search_result: unknown
  status: FlaggedImageStatus
  created_at: string
  reviewed_by: string | null
  reviewed_at: string | null
}

export type PendingFlaggedImage = FlaggedImage & {
  uploader_display_name: string | null
  content_link_path: string
  content_link_label: string
  safe_search_summary: string
}
