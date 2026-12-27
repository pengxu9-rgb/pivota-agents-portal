import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { operationsFrom } from '../lib/public-operations.ts';
import { verifyExample, webhookReference } from '../lib/public-webhooks.ts';

const hooks = registerHooks({
  resolve(name, context, next) {
    return next(name.startsWith('@/lib/') ? new URL('../' + name.slice(2) + '.ts', import.meta.url).href : name, context);
  },
});
const { GET } = await import('../app/reference/webhooks.json/route.ts');
hooks.deregister();

test('public event catalog includes delivery fields, route boundaries and fictional examples', async () => {
  const response = GET();
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /^application\/json/);
  assert.equal(response.headers.get('link'), '<https://developer.pivota.cc/reference/webhooks>; rel="describedby"');
  assert.equal(response.headers.has('set-cookie'), false);
  const body = await response.json();
  assert.deepEqual(body, webhookReference);
  assert.match(body.polling.start_purchase, /sandbox and production.*get_order.*completed/);
  assert.match(body.scope.purchase, /explicitly enabled/);
  assert.equal(body.delivery.deduplicateBy, 'id');
  assert.equal(body.delivery.maxAttempts, 6);
  assert.deepEqual(Object.keys(body.headers).sort(), ['X-Pivota-Delivery','X-Pivota-Event','X-Pivota-Signature','X-Pivota-Timestamp']);
  for (const sample of body.examples) {
    assert.deepEqual(Object.keys(sample), body.envelope.required);
    assert.ok(body.events[sample.type]);
    assert.ok(Number.isFinite(Date.parse(sample.created_at)));
    assert.match(sample.id, /^evt_example_/);
  }
  assert.doesNotMatch(JSON.stringify(body), /ak_(live|test)_|signing_secret|action_url|@|buyer_id|destination_url/);
});

test('the published Node example accepts signed bytes and rejects changed or missing inputs', async () => {
  const { verifyPivotaSignature } = await import('data:text/javascript,' + encodeURIComponent(verifyExample));
  const rawBody = Buffer.from(JSON.stringify(webhookReference.examples[0]));
  const secret = 'offline test value', timestamp = '1798333620';
  const signature = 'v1=' + createHmac('sha256', secret).update(timestamp + '.' + rawBody.toString('utf8')).digest('hex');
  const input = { rawBody, secret, timestamp, signature };
  assert.equal(verifyPivotaSignature(input), true);
  for (const changed of [{rawBody:Buffer.concat([rawBody,Buffer.from(' ')])},{secret:'different'},
    {secret:''},{timestamp:undefined},{timestamp:'1'},{signature:null},{signature:'v1=00'},{rawBody:JSON.parse(rawBody)}]) {
    assert.equal(verifyPivotaSignature({...input,...changed}), false);
  }
});

test('the operation index extracts public fields without resolving external references', () => {
  const path = '/agent/v2/orders/{order_id}';
  const rows = operationsFrom({ paths: {
    [path]: {parameters:[{name:'order_id',in:'path',required:true}],get:{summary:'Get order',responses:{200:{},403:{}}}},
    '/agent/v1/example': {post:{requestBody:{},parameters:[{name:'scope',in:'query'},null]}},
    'https://invalid.example': {get:{}}, '/ref': {$ref:'https://invalid.example'},
  }});
  assert.deepEqual(rows, [
    {method:'GET',path,summary:'Get order',parameters:['order_id (path, required)'],responses:['200','403'],body:false},
    {method:'POST',path:'/agent/v1/example',summary:'',parameters:['scope (query)'],responses:[],body:true},
  ]);
  for (const doc of [null,'',{}, {paths:[]}, {paths:{'/broken':null}}]) assert.deepEqual(operationsFrom(doc),[]);
});
