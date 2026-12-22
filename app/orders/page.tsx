'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Download, Package, RefreshCw, Search, ShoppingCart, Truck, XCircle } from 'lucide-react';
import ConfirmDialog from '@/components/portal/ConfirmDialog';
import EmptyState from '@/components/portal/EmptyState';
import InlineNotice from '@/components/portal/InlineNotice';
import PageHeader from '@/components/portal/PageHeader';
import SectionHeader from '@/components/portal/SectionHeader';
import StatusBadge from '@/components/portal/StatusBadge';
import SurfaceCard from '@/components/portal/SurfaceCard';
import { agentApi } from '@/lib/api-client';
import { fetchAllOrders, filterOrders, isPaidStatus, ORDERS_PAGE_SIZE, ordersToCsv, toOrderRow, type OrderRow } from '@/lib/orders-export';
import { logError } from '@/lib/safe-log';

const STATUS_TONES: Record<string, 'success' | 'warning' | 'critical' | 'info' | 'neutral'> = {
  completed: 'success',
  paid: 'success',
  processing: 'info',
  pending: 'warning',
  refunded: 'neutral',
  cancelled: 'critical',
};

const getOrderErrorMessage = (error: any) =>
  error?.response?.data?.detail || error?.message || 'Failed to load orders.';

// The list reads with the portal session (GET /agents/{agent_id}/orders), so it no longer fails
// for want of an API key held by this browser.
type OrdersLoadErrorKind = 'unavailable';

const isActiveApiKeyError = (error: any) => {
  const code = String(error?.code || '').toUpperCase();
  const detail = getOrderErrorMessage(error).toLowerCase();

  return (
    code === 'ACTIVE_API_KEY_REQUIRED' ||
    detail.includes('invalid api key') ||
    detail.includes('api key not found') ||
    detail.includes('active api key')
  );
};

export default function OrdersPage() {
  const router = useRouter();
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [statusMessage, setStatusMessage] = useState<{ tone: 'success' | 'critical'; text: string } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadErrorKind, setLoadErrorKind] = useState<OrdersLoadErrorKind | null>(null);
  const [pendingAction, setPendingAction] = useState<{ type: 'cancel'; orderId: string } | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<any | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailEvents, setDetailEvents] = useState<any[]>([]);
  const [tracking, setTracking] = useState<any | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);

  useEffect(() => {
    const token = localStorage.getItem('agent_token');
    if (!token) {
      router.push('/login');
      return;
    }

    void loadOrders();
  }, [router]);

  const loadOrders = async () => {
    try {
      setLoading(true);
      setLoadError(null);
      setLoadErrorKind(null);
      const data = await agentApi.getOrders(ORDERS_PAGE_SIZE);
      setOrders((data || []).map(toOrderRow));
    } catch (error: any) {
      logError('Failed to load orders:', error);
      setOrders([]);
      setLoadError(getOrderErrorMessage(error));
      setLoadErrorKind('unavailable');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // Same filters as the list, over every order rather than the newest 100 it shows.
  const handleExport = async () => {
    setExporting(true);
    setStatusMessage(null);
    try {
      const rows = filterOrders(
        await fetchAllOrders((limit, offset) => agentApi.getOrders(limit, offset)),
        searchTerm,
        statusFilter,
      );
      if (rows.length === 0) {
        setStatusMessage({ tone: 'critical', text: 'No orders match these filters, so there is nothing to export.' });
        return;
      }
      const url = URL.createObjectURL(new Blob([ordersToCsv(rows)], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `pivota-orders-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatusMessage({ tone: 'success', text: `Exported ${rows.length} ${rows.length === 1 ? 'order' : 'orders'}.` });
    } catch (error: any) {
      logError('Failed to export orders:', error);
      setStatusMessage({ tone: 'critical', text: 'Your orders could not be exported. Try again in a minute.' });
    } finally {
      setExporting(false);
    }
  };

  const handleOrderAction = async () => {
    if (!pendingAction) {
      return;
    }

    setActionLoading(true);
    try {
      await agentApi.cancelOrder(pendingAction.orderId);
      setStatusMessage({
        tone: 'success',
        text: 'Order cancelled successfully.',
      });

      setPendingAction(null);
      await loadOrders();
    } catch (error: any) {
      setStatusMessage({
        tone: 'critical',
        text: isActiveApiKeyError(error)
          ? `Cancels run with your agent's API key, which this browser doesn't hold. Call POST /agent/v1/orders/${pendingAction.orderId}/${pendingAction.type} from your server.`
          : `Cancel failed: ${error.response?.data?.detail || error.message}`,
      });
    } finally {
      setActionLoading(false);
    }
  };

  const loadOrderDetail = async (order: any) => {
    setSelectedOrder(order);
    setDetailLoading(true);
    setDetailError(null);
    setDetailEvents([]);
    setTracking(null);

    try {
      const [eventsResult, trackingResult] = await Promise.allSettled([
        agentApi.getOrderEvents(50, order.order_id),
        agentApi.trackOrder(order.order_id),
      ]);

      const nextDetailErrors: string[] = [];

      if (eventsResult.status === 'fulfilled') {
        setDetailEvents(eventsResult.value?.events || []);
      } else {
        logError('Failed to load order timeline:', eventsResult.reason);
        setDetailEvents([]);
        nextDetailErrors.push('Order timeline is temporarily unavailable.');
      }

      if (trackingResult.status === 'fulfilled') {
        setTracking(trackingResult.value || null);
      } else {
        logError('Failed to load order tracking:', trackingResult.reason);
        setTracking(null);
        nextDetailErrors.push(
          isActiveApiKeyError(trackingResult.reason)
            ? "Tracking isn't shown here yet: it reads with your agent's API key. Your agent can fetch it with GET /agent/v1/orders/{order_id}/track."
            : 'Tracking details are temporarily unavailable.',
        );
      }

      if (nextDetailErrors.length > 0) {
        setDetailError(nextDetailErrors.join(' '));
      }
    } finally {
      setDetailLoading(false);
    }
  };

  const filteredOrders = useMemo(
    () => filterOrders(orders, searchTerm, statusFilter),
    [orders, searchTerm, statusFilter],
  );

  const hasPaidOrders = filteredOrders.some((order) => isPaidStatus(order.status));

  return (
    <div className="min-h-screen bg-transparent">
      <PageHeader
        title="Orders"
        description="Orders your agent placed, with their payment status and timeline."
        badge={<StatusBadge tone="production">Production</StatusBadge>}
        actions={
          <>
            <button
              onClick={() => {
                setRefreshing(true);
                void loadOrders();
              }}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--portal-border-strong)] bg-[var(--portal-surface)] px-3 py-2 text-sm font-medium text-[var(--portal-fg-muted)] hover:bg-[var(--portal-surface-muted)]"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              onClick={() => void handleExport()}
              disabled={loading || exporting || (filteredOrders.length === 0 && orders.length < ORDERS_PAGE_SIZE)}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--portal-accent)] px-4 py-2.5 text-sm font-medium text-white hover:bg-[var(--portal-accent-strong)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              <span>{exporting ? 'Exporting…' : 'Export CSV'}</span>
            </button>
          </>
        }
      />

      <div className="space-y-6 px-6 py-6">
        {statusMessage ? (
          <InlineNotice tone={statusMessage.tone}>
            {statusMessage.text}
          </InlineNotice>
        ) : null}

        {loadError && loadErrorKind === 'unavailable' ? (
          <InlineNotice tone="warning" title="Orders are temporarily unavailable">
            {loadError}
          </InlineNotice>
        ) : null}

        <SurfaceCard className="p-5">
          <SectionHeader title="Filters" description="Search orders and narrow by current payment state." />
          <div className="mt-5 flex flex-col gap-3 lg:flex-row">
            <label className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--portal-fg-subtle)]" />
              <input
                type="text"
                placeholder="Search order ID or customer email"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                className="w-full rounded-xl border border-[var(--portal-border-strong)] bg-[var(--portal-surface)] py-2.5 pl-10 pr-3 text-sm text-[var(--portal-fg)] outline-none focus:border-[var(--portal-accent)]"
              />
            </label>
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className="rounded-xl border border-[var(--portal-border-strong)] bg-[var(--portal-surface)] px-3 py-2.5 text-sm text-[var(--portal-fg)]"
            >
              <option value="all">All statuses</option>
              <option value="pending">Pending</option>
              <option value="paid">Paid</option>
              <option value="processing">Processing</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
              <option value="refunded">Refunded</option>
            </select>
          </div>
        </SurfaceCard>

        <SurfaceCard className="overflow-hidden">
          <div className="border-b border-[var(--portal-border)] px-5 py-4">
            <SectionHeader title="Order list" description={`${filteredOrders.length} matching orders${orders.length === ORDERS_PAGE_SIZE ? ` in your newest ${ORDERS_PAGE_SIZE}. Export includes older ones.` : ''}`} />
          </div>
          <div className="p-5">
            {loading ? (
              <div className="space-y-3">
                {[0, 1, 2, 3].map((item) => <div key={item} className="h-16 animate-pulse rounded-2xl bg-slate-100" />)}
              </div>
            ) : loadError ? (
              <EmptyState
                icon={<ShoppingCart className="h-5 w-5" />}
                title="Orders unavailable"
                description="Your orders couldn't be loaded. Try Refresh in a minute."
              />
            ) : filteredOrders.length === 0 ? (
              <EmptyState
                icon={<ShoppingCart className="h-5 w-5" />}
                title="No orders found"
                description="Orders will appear here after your integration starts creating or syncing checkout flow activity."
              />
            ) : (
              <>
                {hasPaidOrders ? (
                  <p className="mb-4 text-sm text-[var(--portal-fg-muted)]">
                    For paid and completed orders, the store that sold the order handles returns and refunds.
                  </p>
                ) : null}
                <div className="overflow-x-auto">
                  <table className="min-w-full text-sm">
                    <thead>
                      <tr className="border-b border-[var(--portal-border)] text-left text-xs uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">
                        <th className="px-3 py-3 font-semibold">Order</th>
                        <th className="px-3 py-3 font-semibold">Customer</th>
                        <th className="px-3 py-3 font-semibold">Amount</th>
                        <th className="px-3 py-3 font-semibold">Status</th>
                        <th className="px-3 py-3 font-semibold">Created</th>
                        <th className="px-3 py-3 font-semibold">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredOrders.map((order) => (
                        <tr key={order.id} className="border-b border-[var(--portal-border)] last:border-b-0">
                          <td className="px-3 py-4 font-mono text-[var(--portal-fg)]">{order.order_number || order.id}</td>
                          <td className="px-3 py-4 text-[var(--portal-fg-muted)]">{order.customer_email || 'Guest'}</td>
                          <td className="px-3 py-4 tabular-nums text-[var(--portal-fg)]">${(order.total_amount || 0).toFixed(2)}</td>
                          <td className="px-3 py-4">
                            <StatusBadge tone={STATUS_TONES[(order.status || '').toLowerCase()] || 'neutral'}>
                              {order.status || 'unknown'}
                            </StatusBadge>
                          </td>
                          <td className="px-3 py-4 text-[var(--portal-fg-muted)]">
                            {order.created_at ? new Date(order.created_at).toLocaleDateString() : 'Unknown'}
                          </td>
                          <td className="px-3 py-4">
                            <div className="flex items-center gap-2">
                              {order.status === 'pending' && (
                                <button
                                  onClick={() => setPendingAction({ type: 'cancel', orderId: order.order_id })}
                                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
                                >
                                  <XCircle className="h-3.5 w-3.5" />
                                  <span>Cancel</span>
                                </button>
                              )}
                              <span className="inline-flex items-center gap-1 rounded-lg border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-2.5 py-1.5 text-xs text-[var(--portal-fg-subtle)]">
                                <Package className="h-3.5 w-3.5" />
                                <span>{order.merchant_id || 'Merchant not specified'}</span>
                              </span>
                              <button
                                onClick={() => void loadOrderDetail(order)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[var(--portal-border-strong)] bg-[var(--portal-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--portal-fg-muted)] hover:bg-[var(--portal-surface-muted)]"
                              >
                                <Truck className="h-3.5 w-3.5" />
                                <span>Details</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </SurfaceCard>

        {selectedOrder ? (
          <SurfaceCard className="p-5">
            <SectionHeader
              title={`Order ${selectedOrder.order_number || selectedOrder.order_id}`}
              description="Tracking and timeline sourced from the live order APIs."
            />
            {detailLoading ? (
              <div className="mt-5 space-y-3">
                {[0, 1].map((item) => <div key={item} className="h-16 animate-pulse rounded-2xl bg-slate-100" />)}
              </div>
            ) : (
              <div className="mt-5 space-y-4">
                {detailError ? (
                  <InlineNotice tone={detailError.toLowerCase().includes('active api key') ? 'warning' : 'info'}>
                    {detailError}
                  </InlineNotice>
                ) : null}

                <div className="grid gap-6 xl:grid-cols-[0.8fr_1.2fr]">
                  <div className="space-y-3">
                    <div className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4">
                      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">Fulfillment</p>
                      <p className="mt-3 text-sm font-semibold text-[var(--portal-fg)]">
                        {tracking?.fulfillment_status || 'Detail unavailable'}
                      </p>
                      <p className="mt-1 text-sm text-[var(--portal-fg-muted)]">
                        {tracking?.carrier || 'Tracking unavailable'}
                        {tracking?.tracking_number ? ` · ${tracking.tracking_number}` : ''}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4">
                      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">Customer</p>
                      <p className="mt-3 text-sm text-[var(--portal-fg)]">{selectedOrder.customer_email || 'Guest checkout'}</p>
                    </div>
                  </div>

                  <div className="space-y-3">
                    {detailEvents.length === 0 ? (
                      <EmptyState
                        icon={<ShoppingCart className="h-5 w-5" />}
                        title="No order timeline available"
                        description="The order event feed did not return timeline entries for this order."
                      />
                    ) : (
                      detailEvents.map((event) => (
                        <div
                          key={`${event.id}-${event.event_type}`}
                          className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusBadge tone={event.status === 'failed' ? 'critical' : event.status === 'succeeded' ? 'success' : 'info'}>
                              {event.status || 'event'}
                            </StatusBadge>
                            <p className="font-mono text-sm text-[var(--portal-fg)]">{event.event_type}</p>
                          </div>
                          <div className="mt-2 flex flex-wrap gap-4 text-sm text-[var(--portal-fg-muted)]">
                            <span>{event.currency ? `${event.total_amount ?? 0} ${event.currency}` : 'Amount unavailable'}</span>
                            <span>{event.created_at ? new Date(event.created_at).toLocaleString() : 'Unknown timestamp'}</span>
                          </div>
                          {event.error_message ? <p className="mt-2 text-sm text-rose-600">{event.error_message}</p> : null}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}
          </SurfaceCard>
        ) : null}
      </div>

      <ConfirmDialog
        open={Boolean(pendingAction)}
        title="Cancel order"
        description={pendingAction ? `Cancel ${pendingAction.orderId}?` : ''}
        confirmLabel="Cancel order"
        loading={actionLoading}
        onConfirm={() => void handleOrderAction()}
        onCancel={() => {
          if (!actionLoading) {
            setPendingAction(null);
          }
        }}
      />
    </div>
  );
}
