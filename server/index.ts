import 'dotenv/config';
import { createApp } from './app.ts';
import { MongoShopStore } from './mongoStore.ts';

const PORT = Number(process.env.PORT ?? 4000);
const IS_DEV = process.env.NODE_ENV === 'development';
const HOST = process.env.HOST ?? '0.0.0.0';
const SERVE_STATIC_DIST = !IS_DEV || Boolean(process.env.RENDER);
const MONGODB_URI = process.env.MONGODB_URI?.trim();
const rawDbName = process.env.MONGODB_DB_NAME?.trim() || 'shopledger';
const MONGODB_DB_NAME = rawDbName.replace(/[\s/\\."$*<>:|?]+/g, '_');

async function main() {
  if (!MONGODB_URI) {
    throw new Error(
      'MONGODB_URI is required. Add your MongoDB Atlas connection string to .env or Render Environment Variables.',
    );
  }

  const store = await MongoShopStore.connect(MONGODB_URI, MONGODB_DB_NAME);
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
