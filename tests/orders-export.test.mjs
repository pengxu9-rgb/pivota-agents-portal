import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchAllOrders, filterOrders, ordersToCsv, toOrderRow } from '../lib/orders-export.ts';

// The shape of GET /agents/{agent_id}/orders.
const order = (n, payment_status = 'paid', extra = {}) => ({
  order_id: `ORD_${n}`, merchant_id: 'merch_1', status: 'pending', payment_status, total: '21.98', created_at: '2026-12-01T10:00:00Z', ...extra,
});

test('Paid finds every status that means paid; other filters stay exact', () => {
  const paid = ['paid', 'succeeded', 'completed', 'settled', 'success', 'partially_refunded', 'PAID'];
  const unpaid = ['pending', 'awaiting_payment', 'processing', 'authorized', 'refunded', 'cancelled', 'failed'];
  const rows = [...paid, ...unpaid].map((status, n) => toOrderRow(order(n, status)));
  assert.deepEqual(filterOrders(rows, '', 'paid').map(row => row.status), paid);
  assert.deepEqual(filterOrders(rows, '', 'completed').map(row => row.status), ['completed']);
  assert.equal(filterOrders(rows, '', 'all').length, rows.length);
  assert.deepEqual(filterOrders(rows, 'ord_3', 'paid').map(row => row.id), ['ORD_3']);
});

test('export reads past the first 100 orders and drops one that shifted onto two pages', async () => {
  const all = Array.from({ length: 230 }, (_, n) => order(n));
  const offsets = [];
  const rows = await fetchAllOrders(async (limit, offset) => {
    offsets.push(offset);
    // A new order lands after the first page, so the last one of that page comes back.
    return (offset ? [order('new'), ...all] : all).slice(offset, offset + limit);
  });
  assert.deepEqual(offsets, [0, 100, 200]);
  assert.equal(rows.length, 230);
  assert.equal(new Set(rows.map(row => row.id)).size, 230);
});

test('export stops if the server ignores the offset, and a failed page fails the export', async () => {
  let calls = 0;
  const same = Array.from({ length: 100 }, (_, n) => order(n));
  assert.equal((await fetchAllOrders(async () => { calls++; return same; })).length, 100);
  assert.equal(calls, 2);
  await assert.rejects(fetchAllOrders(async (_, offset) => { if (offset) throw new Error('down'); return same; }), /down/);
});

test('the file quotes awkward values and never lets one run as a formula', () => {
  const csv = ordersToCsv([toOrderRow(order(1)), toOrderRow(order(2, 'paid', { merchant_id: '=HYPERLINK("x","y")', created_at: null }))]);
  assert.equal(csv,
    'order_id,merchant_id,status,amount,created_at\r\n' +
    'ORD_1,merch_1,paid,21.98,2026-12-01T10:00:00Z\r\n' +
    'ORD_2,"\'=HYPERLINK(""x"",""y"")",paid,21.98,\r\n');
});
