import path from 'node:path';
import { startServer } from './index';

const host = process.env.HOST ?? '127.0.0.1';
const file = path.resolve(process.env.WHOS_IN_DATA_FILE || 'server/staging-data/data.json');

startServer({
  host,
  port: Number(process.env.PORT || 8789),
  file,
  webRoot: path.resolve('dist'),
  demoMode: false,
  cardCheckout: null,
}).then(({ port }) => {
  console.log(`Who's In staging listening on ${host}:${port}`);
}).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
