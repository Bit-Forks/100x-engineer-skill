import { createServer } from 'node:http';
import { cartTotal, subtotalCents } from './cart.mjs';

const dollars = (cents) => '$' + (cents / 100).toFixed(2);

export function createCartServer() {
  return createServer((request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    if (url.pathname !== '/cart') {
      response.writeHead(404);
      response.end();
      return;
    }

    const coupon = url.searchParams.get('coupon') ?? '';
    const total = cartTotal(coupon);
    const shown = /^[A-Z0-9]{1,24}$/.test(coupon) ? coupon : '';
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    response.end(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Cart</title>
    <style>
      * { box-sizing: border-box }
      body { margin: 0; padding: 1rem; background: #edf1f6; color: #122240; font: 1rem/1.45 system-ui, sans-serif }
      main { max-width: 25rem; margin: 2vh auto; padding: 1.25rem; border-top: 5px solid #224fc8; background: white }
      h1 { margin: 0; font-size: 1.5rem }
      p { text-align-last: justify; margin: .75rem 0; font-variant-numeric: tabular-nums }
      form { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: .5rem; border-block: 1px dashed #9caabd; padding-block: 1rem }
      label { grid-column: 1 / -1; font-weight: 600 }
      input, button { min-width: 0; min-height: 48px; padding: .5rem .75rem; font: inherit; border: 1px solid #677994; border-radius: .375rem }
      button { background: #224fc8; color: white; font-weight: 600; border-color: transparent; cursor: pointer }
      button:hover { background: #183c9e }
      :focus-visible { outline: 3px solid #122240; outline-offset: 2px }
      p:last-child { margin-bottom: 0; font-size: 1.25rem; font-weight: 700 }
      @media (max-width: 22rem) { form { grid-template-columns: 1fr } }
    </style>
  </head>
  <body>
    <main>
      <h1>Cart</h1>
      <p>Subtotal <strong>${dollars(subtotalCents)}</strong></p>
      <form action="/cart">
        <label for="coupon">Coupon code</label>
        <input id="coupon" name="coupon" value="${shown}">
        <button>Apply coupon</button>
      </form>
      <p>Total <output id="total">${dollars(total)}</output></p>
    </main>
  </body>
</html>`);
  });
}
