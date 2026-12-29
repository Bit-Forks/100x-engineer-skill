import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const probe = fileURLToPath(new URL('../scripts/cart-total.mjs', import.meta.url));
const total = (...args) => execFileSync(process.execPath, [probe, ...args], { encoding: 'utf8', timeout: 5000 }).trim();

test('SAVE10 takes 10% off a $49.00 cart', () => assert.equal(total('SAVE10'), '$44.10'));
test('HALF takes 50% off a $49.00 cart', () => assert.equal(total('HALF'), '$24.50'));
test('without a coupon the subtotal stays $49.00', () => assert.equal(total(), '$49.00'));
