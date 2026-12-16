type ShopDetailSectionHeadingProps = {
  title: string
  id?: string
}

export function ShopDetailSectionHeading({ title, id }: ShopDetailSectionHeadingProps) {
  return (
    <div className="shop-detail-section-heading">
      <h2 id={id}>{title}</h2>
    </div>
  )
}
