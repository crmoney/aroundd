import type { PostgrestError } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { PendingClosureReport } from '../types/database'

type ClosureReportShopRow = {
  id: string
  shop_id: string
  reported_by: string
  reason: string | null
  status: string
  created_at: string
  reviewed_by: string | null
  reviewed_at: string | null
  shops: { name: string; address: string } | { name: string; address: string }[] | null
}

function shopFromRow(row: ClosureReportShopRow): { name: string; address: string } {
  const shop = row.shops
  if (!shop) return { name: 'Unknown shop', address: '' }
  if (Array.isArray(shop)) return shop[0] ?? { name: 'Unknown shop', address: '' }
  return shop
}

function formatSupabaseError(error: PostgrestError, fallback: string): string {
  const parts = [error.message, error.details, error.hint].filter(Boolean)
  return parts.length > 0 ? parts.join(' — ') : fallback
}

export async function hasPendingClosureReport(
  shopId: string,
  userId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from('shop_closure_reports')
    .select('id')
    .eq('shop_id', shopId)
    .eq('reported_by', userId)
    .eq('status', 'pending')
    .limit(1)
    .maybeSingle()

  if (error) throw new Error(formatSupabaseError(error, 'Failed to check report status'))
  return Boolean(data)
}

export async function submitClosureReport(
  shopId: string,
  userId: string,
  reason: string,
): Promise<void> {
  const trimmedReason = reason.trim()

  const { error } = await supabase.from('shop_closure_reports').insert({
    shop_id: shopId,
    reported_by: userId,
    reason: trimmedReason || null,
    status: 'pending',
  })

  if (error) throw new Error(formatSupabaseError(error, 'Failed to submit closure report'))
}

export async function getPendingClosureReports(): Promise<PendingClosureReport[]> {
  const { data, error } = await supabase
    .from('shop_closure_reports')
    .select(
      'id, shop_id, reported_by, reason, status, created_at, reviewed_by, reviewed_at, shops(name, address)',
    )
    .eq('status', 'pending')
    .order('created_at', { ascending: true })

  if (error) throw new Error(formatSupabaseError(error, 'Failed to load closure reports'))

  return (data ?? []).map((row) => {
    const report = row as ClosureReportShopRow
    const shop = shopFromRow(report)

    return {
      id: report.id,
      shop_id: report.shop_id,
      reported_by: report.reported_by,
      reason: report.reason,
      status: 'pending',
      created_at: report.created_at,
      reviewed_by: report.reviewed_by,
      reviewed_at: report.reviewed_at,
      shop_name: shop.name,
      shop_address: shop.address,
    }
  })
}

export async function confirmShopClosure(reportId: string, shopId: string): Promise<void> {
  if (!reportId.trim()) {
    throw new Error('Missing closure report id')
  }

  if (!shopId.trim()) {
    throw new Error('Missing shop id on closure report')
  }

  const { error } = await supabase.rpc('confirm_shop_closure', {
    report_id: reportId,
  })

  if (error) {
    throw new Error(formatSupabaseError(error, 'Failed to confirm shop closure'))
  }
}

export async function dismissClosureReport(reportId: string): Promise<void> {
  if (!reportId.trim()) {
    throw new Error('Missing closure report id')
  }

  const { error } = await supabase.rpc('dismiss_shop_closure_report', {
    report_id: reportId,
  })

  if (error) {
    throw new Error(formatSupabaseError(error, 'Failed to dismiss closure report'))
  }
}
