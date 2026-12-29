import { once } from 'node:events';
import { get } from 'node:http';
import { createCartServer } from '../src/server.mjs';

const server = createCartServer().listen(0, '127.0.0.1');
await once(server, 'listening');
try {
  const url = new URL(`http://127.0.0.1:${server.address().port}/cart`);
  const [, , coupon] = process.argv;
  if (coupon !== undefined) url.searchParams.set('coupon', coupon);
  const [response] = await once(get(url, { agent: false }), 'response');
  response.setEncoding('utf8');
  let page = '';
  for await (const chunk of response) page += chunk;
  const total = /id="total">([^<]+)/.exec(page)?.[1];
  if (response.statusCode !== 200 || !total) throw new Error('Cart page did not return a total');
  console.log(total);
} finally {
  server.close();
}
