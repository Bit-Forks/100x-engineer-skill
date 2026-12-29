import { createCartServer } from '../src/server.mjs';

const server = createCartServer().listen(0, '127.0.0.1', () => {
  console.log(`http://127.0.0.1:${server.address().port}/cart`);
});
