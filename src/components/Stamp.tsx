import { useId } from 'react'
import {
  buildStampAriaLabel,
  formatStampDate,
  formatStampDateLines,
  resolveStampShopType,
  splitStampNameLines,
  stampCityFontSize,
  stampInkColor,
  stampNameFontSize,
  stampRotationDegrees,
} from '../lib/stampUtils'
import type { ShopType } from '../types/database'

type StampProps = {
  shopId: string
  shopName: string
  city: string
  shopType: ShopType
  date?: string
  size?: number
  className?: string
}

const STAMP_FONT = 'var(--font-mono)'
const STAMP_FONT_WEIGHT = 600
const STAMP_BOOK_PATH =
  'M78,86 C86,82 94,82 100,87 C106,82 114,82 122,86 L122,108 C114,104 106,104 100,109 C94,104 86,104 78,108 Z M100,87 L100,109'

function StampOpenBook({ color }: { color: string }) {
  return (
    <path
      d={STAMP_BOOK_PATH}
      fill="none"
      stroke={color}
      strokeWidth="2"
      strokeLinejoin="round"
    />
  )
}

function BookstoreStamp({
  id,
  shopName,
  city,
  date,
  color,
}: {
  id: string
  shopName: string
  city: string
  date?: string
  color: string
}) {
  const nameSize = stampNameFontSize(shopName)
  const citySize = stampCityFontSize(city)

  return (
    <>
      <circle cx="100" cy="100" r="95" fill="none" stroke={color} strokeWidth="3" />
      <circle cx="100" cy="100" r="89" fill="none" stroke={color} strokeWidth="1" />
      <circle
        cx="100"
        cy="100"
        r="58"
        fill="none"
        stroke={color}
        strokeWidth="1.2"
        strokeDasharray="4 4"
      />
      <text x="22" y="104" fill={color} fontSize="12" aria-hidden="true">
        ✦
      </text>
      <text x="178" y="104" fill={color} fontSize="12" aria-hidden="true">
        ✦
      </text>
      <defs>
        <path id={`${id}-top-arc`} d="M 26,100 A 74,74 0 0,1 174,100" />
        <path id={`${id}-bottom-arc`} d="M 16,100 A 84,84 0 0,0 184,100" />
      </defs>
      <text
        fill={color}
        fontSize={nameSize}
        fontFamily={STAMP_FONT}
        fontWeight={STAMP_FONT_WEIGHT}
        letterSpacing="0.06em"
      >
        <textPath href={`#${id}-top-arc`} startOffset="50%" textAnchor="middle">
          {shopName.toUpperCase()}
        </textPath>
      </text>
      <text
        fill={color}
        fontSize={citySize}
        fontFamily={STAMP_FONT}
        fontWeight={STAMP_FONT_WEIGHT}
        letterSpacing="0.08em"
      >
        <textPath href={`#${id}-bottom-arc`} startOffset="50%" textAnchor="middle">
          {city.toUpperCase()}
        </textPath>
      </text>
      <StampOpenBook color={color} />
      {date ? (
        <text
          x="100"
          y="128"
          textAnchor="middle"
          fill={color}
          fontSize="11"
          fontFamily={STAMP_FONT}
          fontWeight={STAMP_FONT_WEIGHT}
          letterSpacing="1"
        >
          {formatStampDate(date)}
        </text>
      ) : null}
    </>
  )
}

function RecordStoreStamp({
  id,
  shopName,
  city,
  date,
  color,
}: {
  id: string
  shopName: string
  city: string
  date?: string
  color: string
}) {
  const dateLines = date ? formatStampDateLines(date) : null
  const nameSize = stampNameFontSize(shopName)
  const citySize = stampCityFontSize(city)

  return (
    <>
      <circle cx="100" cy="100" r="95" fill="none" stroke={color} strokeWidth="3" />
      {[78, 66, 54, 42].map((radius) => (
        <circle
          key={radius}
          cx="100"
          cy="100"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="1"
          opacity="0.55"
        />
      ))}
      <circle cx="100" cy="100" r="30" fill={color} />
      {dateLines ? (
        <>
          <text
            x="100"
            y="97"
            textAnchor="middle"
            fill="var(--paper-cream)"
            fontSize="10"
            fontFamily={STAMP_FONT}
            fontWeight={STAMP_FONT_WEIGHT}
          >
            {dateLines.monthDay}
          </text>
          <text
            x="100"
            y="110"
            textAnchor="middle"
            fill="var(--paper-cream)"
            fontSize="10"
            fontFamily={STAMP_FONT}
            fontWeight={STAMP_FONT_WEIGHT}
          >
            {dateLines.year}
          </text>
        </>
      ) : null}
      <defs>
        <path id={`${id}-record-top`} d="M 26,100 A 74,74 0 0,1 174,100" />
        <path id={`${id}-record-bottom`} d="M 16,100 A 84,84 0 0,0 184,100" />
      </defs>
      <text
        fill={color}
        fontSize={nameSize}
        fontFamily={STAMP_FONT}
        fontWeight={STAMP_FONT_WEIGHT}
        letterSpacing="0.06em"
      >
        <textPath href={`#${id}-record-top`} startOffset="50%" textAnchor="middle">
          {shopName.toUpperCase()}
        </textPath>
      </text>
      <text
        fill={color}
        fontSize={citySize}
        fontFamily={STAMP_FONT}
        fontWeight={STAMP_FONT_WEIGHT}
        letterSpacing="0.08em"
      >
        <textPath href={`#${id}-record-bottom`} startOffset="50%" textAnchor="middle">
          {city.toUpperCase()}
        </textPath>
      </text>
    </>
  )
}

function BooksRecordsStamp({
  shopName,
  city,
  date,
  color,
}: {
  shopName: string
  city: string
  date?: string
  color: string
}) {
  const [lineOne, lineTwo] = splitStampNameLines(shopName, 14)
  const longest = Math.max(lineOne.length, lineTwo?.length ?? lineOne.length)
  const nameSize = lineTwo
    ? longest > 15
      ? 10
      : longest > 12
        ? 11
        : 12.5
    : longest > 14
      ? 13
      : 15.5

  return (
    <>
      <rect
        x="24"
        y="22"
        width="152"
        height="156"
        rx="12"
        fill="none"
        stroke={color}
        strokeWidth="3"
      />
      <text
        x="100"
        y="44"
        textAnchor="middle"
        fill={color}
        fontSize="9.5"
        fontFamily={STAMP_FONT}
        fontWeight={STAMP_FONT_WEIGHT}
        letterSpacing="0.16em"
      >
        BOOKS · RECORDS
      </text>
      <text
        x="100"
        y={lineTwo ? 78 : 84}
        textAnchor="middle"
        fill={color}
        fontSize={nameSize}
        fontFamily="var(--font-display)"
        fontWeight="600"
      >
        {lineOne}
      </text>
      {lineTwo ? (
        <text
          x="100"
          y="96"
          textAnchor="middle"
          fill={color}
          fontSize={nameSize - 1}
          fontFamily="var(--font-display)"
          fontWeight="600"
        >
          {lineTwo}
        </text>
      ) : null}
      <line x1="42" y1="112" x2="158" y2="112" stroke={color} strokeWidth="1.2" opacity="0.75" />
      <text
        x="100"
        y="132"
        textAnchor="middle"
        fill={color}
        fontSize="10.5"
        fontFamily={STAMP_FONT}
        fontWeight={STAMP_FONT_WEIGHT}
        letterSpacing="0.06em"
      >
        {city.toUpperCase()}
      </text>
      {date ? (
        <text
          x="100"
          y="152"
          textAnchor="middle"
          fill={color}
          fontSize="9.5"
          fontFamily={STAMP_FONT}
          fontWeight={STAMP_FONT_WEIGHT}
        >
          {formatStampDate(date)}
        </text>
      ) : null}
    </>
  )
}

export function Stamp({
  shopId,
  shopName,
  city,
  shopType,
  date,
  size = 120,
  className,
}: StampProps) {
  const reactId = useId().replace(/:/g, '')
  const color = stampInkColor(shopId)
  const rotation = stampRotationDegrees(shopId)
  const stampType = resolveStampShopType(shopType)
  const filterId = `${reactId}-ink`
  const ariaLabel = buildStampAriaLabel(shopName, city, date)

  return (
    <svg
      role="img"
      aria-label={ariaLabel}
      viewBox="0 0 200 200"
      width={size}
      height={size}
      overflow="visible"
      className={className ? `stamp ${className}` : 'stamp'}
      style={{ transform: `rotate(${rotation}deg)`, overflow: 'visible' }}
    >
      <defs>
        <filter id={filterId} x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed={reactId.length} />
          <feDisplacementMap in="SourceGraphic" scale="0.45" />
        </filter>
      </defs>
      <g className="stamp-ink" filter={`url(#${filterId})`}>
        {stampType === 'record_store' ? (
          <RecordStoreStamp
            id={reactId}
            shopName={shopName}
            city={city}
            date={date}
            color={color}
          />
        ) : stampType === 'books_records' ? (
          <BooksRecordsStamp shopName={shopName} city={city} date={date} color={color} />
        ) : (
          <BookstoreStamp
            id={reactId}
            shopName={shopName}
            city={city}
            date={date}
            color={color}
          />
        )}
      </g>
    </svg>
  )
}
