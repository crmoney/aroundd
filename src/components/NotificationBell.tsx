import { Bell } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import {
  formatRelativeNotificationTime,
  getNotificationDisplay,
  getRecentNotifications,
  getUnreadNotificationCount,
  markAllNotificationsRead,
} from '../lib/notifications'
import type { NotificationDisplay } from '../types/database'
import { LiveAlert, LiveStatus } from './LiveMessage'

const POLL_INTERVAL_MS = 45_000

function formatBadgeCount(count: number): string {
  if (count > 9) return '9+'
  return String(count)
}

export function NotificationBell() {
  const { user } = useAuth()
  const userId = user?.id
  const { pathname } = useLocation()
  const containerRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [unreadCount, setUnreadCount] = useState(0)
  const [notifications, setNotifications] = useState<NotificationDisplay[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (userId === undefined) return
    const activeUserId = userId

    let cancelled = false

    async function refreshUnreadCount() {
      try {
        const count = await getUnreadNotificationCount(activeUserId)
        if (!cancelled) setUnreadCount(count)
      } catch {
        if (!cancelled) setUnreadCount(0)
      }
    }

    void refreshUnreadCount()
    const interval = window.setInterval(() => void refreshUnreadCount(), POLL_INTERVAL_MS)

    return () => {
      cancelled = true
      window.clearInterval(interval)
    }
  }, [userId, pathname])

  useEffect(() => {
    if (!open) return

    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false)
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  if (userId === undefined) return null
  const activeUserId = userId

  async function handleToggle() {
    if (open) {
      setOpen(false)
      return
    }

    setLoading(true)
    setError(null)
    setUnreadCount(0)

    try {
      await markAllNotificationsRead(activeUserId)
      const recent = await getRecentNotifications(activeUserId)
      setNotifications(recent)
      setOpen(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load notifications')
      try {
        const count = await getUnreadNotificationCount(activeUserId)
        setUnreadCount(count)
      } catch {
        setUnreadCount(0)
      }
    } finally {
      setLoading(false)
    }
  }

  const visibleNotifications = notifications.flatMap((notification) => {
    const display = getNotificationDisplay(notification)
    return display ? [{ notification, display }] : []
  })

  return (
    <div className="notification-bell" ref={containerRef}>
      <button
        type="button"
        className="notification-bell-button"
        aria-label={
          unreadCount > 0
            ? `Notifications, ${unreadCount} unread`
            : 'Notifications'
        }
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => void handleToggle()}
      >
        <Bell size={20} aria-hidden="true" />
        {unreadCount > 0 ? (
          <span className="notification-bell-badge" aria-hidden="true">
            {formatBadgeCount(unreadCount)}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="notification-panel" role="dialog" aria-label="Notifications">
          <div className="notification-panel-header">
            <h2>Notifications</h2>
          </div>

          {loading ? (
            <LiveStatus className="form-help notification-panel-status" message="Loading…" />
          ) : error ? (
            <LiveAlert className="form-error notification-panel-status" message={error} />
          ) : visibleNotifications.length === 0 ? (
            <p className="notification-panel-empty">No notifications yet</p>
          ) : (
            <ul className="notification-list">
              {visibleNotifications.map(({ notification, display }) => (
                <li key={notification.id}>
                  <Link
                    to={display.link}
                    className="notification-item"
                    onClick={() => setOpen(false)}
                  >
                    <p className="notification-item-message">{display.message}</p>
                    <time
                      className="notification-item-time"
                      dateTime={notification.created_at}
                    >
                      {formatRelativeNotificationTime(notification.created_at)}
                    </time>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  )
}
