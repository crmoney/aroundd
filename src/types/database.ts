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
  website: string | null
  google_place_id: string | null
  created_by: string | null
  is_closed: boolean
  is_archived: boolean
  town: string | null
  neighborhood: string | null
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
  website: string | null
  google_place_id: string | null
  created_by: string | null
  town: string
  neighborhood: string | null
}
