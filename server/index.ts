import 'dotenv/config';
import { DEFAULT_DB_PATH } from './db.ts';
import { createApp } from './app.ts';
import { MongoShopStore } from './mongoStore.ts';
import { SqliteShopStore } from './sqliteStore.ts';
import type { ShopStore } from './store.ts';

const PORT = Number(process.env.PORT ?? 4000);
const IS_DEV = process.env.NODE_ENV === 'development';
const HOST = process.env.HOST ?? '0.0.0.0';
const SERVE_STATIC_DIST = !IS_DEV || Boolean(process.env.RENDER);
const MONGODB_URI = process.env.MONGODB_URI?.trim();
const rawDbName = process.env.MONGODB_DB_NAME?.trim() || 'shopledger';
const MONGODB_DB_NAME = rawDbName.replace(/[\s/\\."$*<>:|?]+/g, '_');

async function main() {
  let store: ShopStore;

  if (MONGODB_URI) {
    store = await MongoShopStore.connect(MONGODB_URI, MONGODB_DB_NAME);
  } else {
    const dbPath = process.env.SHOP_DB_PATH ?? DEFAULT_DB_PATH;
    store = new SqliteShopStore(dbPath);
  }

  const app = createApp(store, { serveStaticDist: SERVE_STATIC_DIST });

  app.listen(PORT, HOST, () => {
    console.log(`ShopLedger API listening on http://${HOST}:${PORT}`);
    console.log(`Database engine: ${store.storageLabel}`);
  });
}

main().catch((err) => {
  console.error('Failed to start ShopLedger server:', err);
  process.exit(1);
});
