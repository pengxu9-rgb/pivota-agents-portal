/** One row of the Orders page. `status` is the payment status, or the order status when there is none. */
export type OrderRow = {
  id: string;
  order_id: string;
  order_number: string;
  customer_email?: string;
  total_amount: number;
  currency?: string;
  status?: string;
  created_at?: string;
  merchant_id?: string;
};

// The payment statuses that mean the buyer paid, as the backend's own dashboards count them.
const PAID_STATUSES = new Set(['paid', 'completed', 'succeeded', 'success', 'settled', 'partially_refunded']);

export const isPaidStatus = (status?: string) => PAID_STATUSES.has((status || '').toLowerCase());

export function toOrderRow(order: any): OrderRow {
  return {
    id: order.order_id,
    order_id: order.order_id,
    order_number: order.order_id,
    customer_email: order.customer_email,
    total_amount: Number(order.total ?? order.amount ?? 0) || 0,
    currency: order.currency ? String(order.currency).toUpperCase() : undefined,
    status: order.payment_status || order.status,
    created_at: order.created_at,
    merchant_id: order.merchant_id,
  };
}

/** The amount with its currency code. An order without one shows the bare number: never assume dollars. */
export const formatAmount = (order: OrderRow) =>
  [order.total_amount.toFixed(2), order.currency].filter(Boolean).join(' ');

export function filterOrders(orders: OrderRow[], searchTerm: string, statusFilter: string): OrderRow[] {
  const term = searchTerm.toLowerCase();
  return orders.filter((order) => {
    const matchesSearch =
      !term || order.order_number?.toLowerCase().includes(term) || order.customer_email?.toLowerCase().includes(term);
    const matchesStatus =
      statusFilter === 'all' || (statusFilter === 'paid' ? isPaidStatus(order.status) : order.status === statusFilter);
    return matchesSearch && matchesStatus;
  });
}

export const ORDERS_PAGE_SIZE = 100; // the most the backend returns in one call

/** Every order, not only the page on screen. An order placed while we read shifts the pages, so repeats are dropped. */
export async function fetchAllOrders(fetchPage: (limit: number, offset: number) => Promise<any[]>): Promise<OrderRow[]> {
  const rows = new Map<string, OrderRow>();
  for (let offset = 0; ; offset += ORDERS_PAGE_SIZE) {
    const page = await fetchPage(ORDERS_PAGE_SIZE, offset);
    const before = rows.size;
    for (const order of page) rows.set(order.order_id, toOrderRow(order));
    // A page with nothing new also ends it, so a server that ignores `offset` cannot loop us forever.
    if (page.length < ORDERS_PAGE_SIZE || rows.size === before) return [...rows.values()];
  }
}

function csvCell(value: unknown): string {
  let text = String(value ?? '');
  // A spreadsheet runs a cell that starts with one of these as a formula.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function ordersToCsv(orders: OrderRow[]): string {
  return [
    ['order_id', 'merchant_id', 'status', 'amount', 'currency', 'created_at'],
    ...orders.map((order) => [order.order_id, order.merchant_id, order.status, order.total_amount.toFixed(2), order.currency, order.created_at]),
  ].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
