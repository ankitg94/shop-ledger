import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  parseCookieHeader,
} from './auth.ts';
import type { AuthUser } from './auth.ts';
import type { ShopStore } from './store.ts';
import { isWhatsAppConfigured, sendWhatsAppMessage } from './whatsapp.ts';
import type { WhatsAppSenderFn } from './whatsapp.ts';
import {
  createDemoState,
  createEmptyState,
  parseAndValidateBackup,
} from '../src/store/shopLogic.ts';

interface AuthedRequest extends Request {
  authUser?: AuthUser;
}

function setSessionCookie(req: Request, res: Response, rawToken: string): void {
  const isHttps =
    req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.cookie(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps,
    path: '/',
    maxAge: SESSION_TTL_MS,
  });
}

export function createApp(
  store: ShopStore,
  options: {
    serveStaticDist?: boolean;
    distDir?: string;
    whatsappSender?: WhatsAppSenderFn;
  } = {},
) {
  const whatsappSender = options.whatsappSender ?? sendWhatsAppMessage;
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '5mb' }));

  const requireAuth = async (
    req: AuthedRequest,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const token = parseCookieHeader(req.headers.cookie, SESSION_COOKIE_NAME);
      const user = await store.getSessionUser(token);
      if (!user) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      req.authUser = user;
      next();
    } catch (err) {
      next(err);
    }
  };

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      database: store.engineName,
      storageLabel: store.storageLabel,
    });
  });

  app.get('/api/auth/status', async (req, res, next) => {
    try {
      const token = parseCookieHeader(req.headers.cookie, SESSION_COOKIE_NAME);
      const [needsSetup, user] = await Promise.all([
        store.hasAnyOwnerAccount().then((has) => !has),
        store.getSessionUser(token),
      ]);
      res.json({
        needsSetup,
        user,
        database: store.engineName,
        storageLabel: store.storageLabel,
        whatsappConfigured:
          Boolean(options.whatsappSender) || isWhatsAppConfigured(),
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/setup', async (req, res) => {
    try {
      const { username, password, whatsappNumber } = req.body ?? {};
      const { user, recoveryCode } = await store.registerOwner(
        String(username ?? ''),
        String(password ?? ''),
        String(whatsappNumber ?? ''),
      );
      const token = await store.createSession(user.id);
      setSessionCookie(req, res, token);
      res.status(201).json({ user, recoveryCode });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Setup failed.',
      });
    }
  });

  app.post('/api/auth/login', async (req, res, next) => {
    try {
      const { username, password } = req.body ?? {};
      const user = await store.authenticateUser(
        String(username ?? ''),
        String(password ?? ''),
      );
      if (!user) {
        res.status(401).json({ error: 'Invalid username or password.' });
        return;
      }
      const token = await store.createSession(user.id);
      setSessionCookie(req, res, token);
      res.json({ user });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/forgot-password', async (req, res) => {
    try {
      const { username, recoveryCode, newPassword } = req.body ?? {};
      const { user, newRecoveryCode } = await store.resetPasswordWithRecovery(
        String(username ?? ''),
        String(recoveryCode ?? ''),
        String(newPassword ?? ''),
      );
      const token = await store.createSession(user.id);
      setSessionCookie(req, res, token);
      res.json({ user, newRecoveryCode });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'PIN reset failed.',
      });
    }
  });

  app.post('/api/auth/change-password', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const { currentPassword, newPassword } = req.body ?? {};
      await store.changePassword(
        req.authUser!.id,
        String(currentPassword ?? ''),
        String(newPassword ?? ''),
      );
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Could not change PIN.',
      });
    }
  });

  app.post('/api/auth/recovery-code', requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const recoveryCode = await store.regenerateRecoveryCode(req.authUser!.id);
      res.json({ recoveryCode });
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/auth/whatsapp', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const whatsappNumber = await store.updateWhatsAppNumber(
        req.authUser!.id,
        String(req.body?.whatsappNumber ?? ''),
      );
      res.json({ whatsappNumber });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Could not save WhatsApp number.',
      });
    }
  });

  app.post('/api/auth/forgot-pin/send-otp', async (req, res) => {
    try {
      const { username } = req.body ?? {};
      const result = await store.requestWhatsAppOtp(
        String(username ?? ''),
        whatsappSender,
      );
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error ? err.message : 'Could not send WhatsApp OTP.',
      });
    }
  });

  app.post('/api/auth/forgot-pin/verify-otp', async (req, res) => {
    try {
      const { username, otp, newPassword } = req.body ?? {};
      const user = await store.verifyWhatsAppOtpAndResetPin(
        String(username ?? ''),
        String(otp ?? ''),
        String(newPassword ?? ''),
      );
      const token = await store.createSession(user.id);
      setSessionCookie(req, res, token);
      res.json({ user });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Invalid or expired OTP.',
      });
    }
  });

  app.post('/api/auth/logout', async (req, res, next) => {
    try {
      const token = parseCookieHeader(req.headers.cookie, SESSION_COOKIE_NAME);
      await store.deleteSession(token);
      res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Protected Shop Routes
  app.get('/api/state', requireAuth, async (_req, res, next) => {
    try {
      res.json({ state: await store.getFullShopState() });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/products', requireAuth, async (req, res) => {
    try {
      const product = await store.upsertProduct(req.body ?? {});
      res.json({ product, state: await store.getFullShopState() });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Could not save product.',
      });
    }
  });

  app.post('/api/products/:id/stock', requireAuth, async (req, res) => {
    try {
      const delta = Number(req.body?.delta ?? 0);
      await store.adjustProductStock(String(req.params.id), delta);
      res.json({ state: await store.getFullShopState() });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Could not adjust stock.',
      });
    }
  });

  app.delete('/api/products/:id', requireAuth, async (req, res, next) => {
    try {
      await store.deleteProduct(String(req.params.id));
      res.json({ state: await store.getFullShopState() });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/customers', requireAuth, async (req, res) => {
    try {
      const customer = await store.upsertCustomer(req.body ?? {});
      res.json({ customer, state: await store.getFullShopState() });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Could not save customer.',
      });
    }
  });

  app.delete('/api/customers/:id', requireAuth, async (req, res, next) => {
    try {
      await store.deleteCustomer(String(req.params.id));
      res.json({ state: await store.getFullShopState() });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/debt', requireAuth, async (req, res) => {
    try {
      const transaction = await store.recordDebtEntry(req.body ?? {});
      res.json({ transaction, state: await store.getFullShopState() });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error ? err.message : 'Could not record debt entry.',
      });
    }
  });

  app.post('/api/bills', requireAuth, async (req, res) => {
    try {
      const invoice = await store.createBill(req.body ?? {});
      res.status(201).json({ invoice, state: await store.getFullShopState() });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Could not create bill.',
      });
    }
  });

  app.put('/api/settings', requireAuth, async (req, res) => {
    try {
      await store.updateSettings(req.body ?? {});
      res.json({ state: await store.getFullShopState() });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error ? err.message : 'Could not update settings.',
      });
    }
  });

  app.post('/api/backup/import', requireAuth, async (req, res) => {
    try {
      const rawJson = String(req.body?.rawJson ?? '');
      const parsed = parseAndValidateBackup(rawJson);
      await store.importBackup(parsed);
      res.json({ state: await store.getFullShopState() });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Backup import failed.',
      });
    }
  });

  app.post('/api/backup/demo', requireAuth, async (_req, res, next) => {
    try {
      await store.importBackup(createDemoState());
      res.json({ state: await store.getFullShopState() });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/backup/reset', requireAuth, async (_req, res, next) => {
    try {
      const currentSettings = await store.getSettings();
      await store.importBackup(createEmptyState(currentSettings));
      res.json({ state: await store.getFullShopState() });
    } catch (err) {
      next(err);
    }
  });

  if (options.serveStaticDist) {
    const distDir = options.distDir ?? path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  return app;
}
