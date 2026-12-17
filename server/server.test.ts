import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { SqliteShopStore } from './sqliteStore.ts';
import { createApp } from './app.ts';

import type { WhatsAppSenderFn } from './whatsapp.ts';

async function startTestServer(whatsappSender?: WhatsAppSenderFn) {
  const store = new SqliteShopStore(':memory:');
  const app = createApp(store, { whatsappSender });
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;
  return { store, server, baseUrl };
}

describe('SQLite + Auth API', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop()!;
      await fn();
    }
  });

  it('blocks unauthenticated requests and enforces owner setup + login', async () => {
    const { store, server, baseUrl } = await startTestServer();
    cleanups.push(
      () =>
        new Promise((resolve) => {
          server.close(async () => {
            await store.close();
            resolve();
          });
        }),
    );

    const statusRes = await fetch(`${baseUrl}/api/auth/status`);
    expect(statusRes.status).toBe(200);
    expect(await statusRes.json()).toMatchObject({
      needsSetup: true,
      user: null,
      database: 'sqlite',
    });

    const blockedRes = await fetch(`${baseUrl}/api/state`);
    expect(blockedRes.status).toBe(401);

    const setupRes = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'shopowner', password: 'secret123' }),
    });
    expect(setupRes.status).toBe(201);
    const cookie = setupRes.headers.get('set-cookie')?.split(';')[0] ?? '';
    expect(cookie).toContain('shopledger_session=');

    // Duplicate setup is rejected
    const dupRes = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'hacker', password: 'secret123' }),
    });
    expect(dupRes.status).toBe(400);

    // Authenticated state fetch succeeds
    const stateRes = await fetch(`${baseUrl}/api/state`, {
      headers: { Cookie: cookie },
    });
    expect(stateRes.status).toBe(200);
    const { state } = await stateRes.json();
    expect(state.products.length).toBeGreaterThan(0);

    // Logout invalidates session
    await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: cookie },
    });
    const afterLogout = await fetch(`${baseUrl}/api/state`, {
      headers: { Cookie: cookie },
    });
    expect(afterLogout.status).toBe(401);

    // Wrong password fails
    const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'shopowner', password: 'wrong' }),
    });
    expect(badLogin.status).toBe(401);
  });

  it('persists bills, stock deductions, and debt ledger atomically in SQLite', async () => {
    const { store, server, baseUrl } = await startTestServer();
    cleanups.push(
      () =>
        new Promise((resolve) => {
          server.close(async () => {
            await store.close();
            resolve();
          });
        }),
    );

    const setupRes = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'owner', password: 'pass1234' }),
    });
    const cookie = setupRes.headers.get('set-cookie')?.split(';')[0] ?? '';

    const beforeRes = await fetch(`${baseUrl}/api/state`, {
      headers: { Cookie: cookie },
    });
    const before = (await beforeRes.json()).state;
    const riceBefore = before.products.find(
      (p: { id: string }) => p.id === 'prod_rice',
    ).stock;

    // Create a partial-payment bill for Ramesh
    const billRes = await fetch(`${baseUrl}/api/bills`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        items: [{ productId: 'prod_rice', qty: 2 }],
        customerId: 'cust_ramesh',
        discount: 0,
        taxPercent: 0,
        amountPaid: 300,
        paymentMode: 'Split',
        note: 'SQLite test bill',
      }),
    });
    expect(billRes.status).toBe(201);
    const { invoice, state: after } = await billRes.json();
    expect(invoice.total).toBe(960);
    expect(invoice.amountDue).toBe(660);

    const riceAfter = after.products.find(
      (p: { id: string }) => p.id === 'prod_rice',
    ).stock;
    expect(riceAfter).toBe(riceBefore - 2);

    const creditTx = after.debtTransactions.find(
      (tx: { invoiceId?: string }) => tx.invoiceId === invoice.id,
    );
    expect(creditTx).toBeDefined();
    expect(creditTx.amount).toBe(660);

    // Failed credit bill for walk-in customer rolls back cleanly without changing nextInvoiceNumber
    const failRes = await fetch(`${baseUrl}/api/bills`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        items: [{ productId: 'prod_rice', qty: 1 }],
        discount: 0,
        taxPercent: 0,
        amountPaid: 0,
        paymentMode: 'Credit',
      }),
    });
    expect(failRes.status).toBe(400);

    const checkRes = await fetch(`${baseUrl}/api/state`, {
      headers: { Cookie: cookie },
    });
    const checkState = (await checkRes.json()).state;
    expect(checkState.settings.nextInvoiceNumber).toBe(
      after.settings.nextInvoiceNumber,
    );
    expect(
      checkState.products.find((p: { id: string }) => p.id === 'prod_rice')
        .stock,
    ).toBe(riceAfter);
  });

  it('supports Forgot PIN reset with recovery code rotation and PIN change', async () => {
    const { store, server, baseUrl } = await startTestServer();
    cleanups.push(
      () =>
        new Promise((resolve) => {
          server.close(async () => {
            await store.close();
            resolve();
          });
        }),
    );

    const setupRes = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'owner', password: '1234' }),
    });
    expect(setupRes.status).toBe(201);
    const oldCookie = setupRes.headers.get('set-cookie')?.split(';')[0] ?? '';
    const { recoveryCode } = await setupRes.json();
    expect(recoveryCode).toMatch(/^SL-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);

    // Invalid recovery code fails
    const badReset = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'owner',
        recoveryCode: 'SL-0000-0000-0000',
        newPassword: '5678',
      }),
    });
    expect(badReset.status).toBe(400);

    // Valid recovery code resets PIN, rotates code, invalidates old session
    const resetRes = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'owner',
        recoveryCode: recoveryCode.toLowerCase(),
        newPassword: '5678',
      }),
    });
    expect(resetRes.status).toBe(200);
    const newCookie = resetRes.headers.get('set-cookie')?.split(';')[0] ?? '';
    const { newRecoveryCode } = await resetRes.json();
    expect(newRecoveryCode).not.toBe(recoveryCode);

    // Old session cookie was invalidated
    const oldSessCheck = await fetch(`${baseUrl}/api/state`, {
      headers: { Cookie: oldCookie },
    });
    expect(oldSessCheck.status).toBe(401);

    // Old recovery code cannot be reused
    const reuseRes = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'owner',
        recoveryCode,
        newPassword: '9999',
      }),
    });
    expect(reuseRes.status).toBe(400);

    // Change PIN while authenticated
    const changeRes = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: newCookie },
      body: JSON.stringify({ currentPassword: '5678', newPassword: '9876' }),
    });
    expect(changeRes.status).toBe(200);

    const loginNew = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'owner', password: '9876' }),
    });
    expect(loginNew.status).toBe(200);
  });

  it('sends 6-digit OTP to WhatsApp, enforces cooldown/attempt limit, and resets PIN', async () => {
    const sentMessages: Array<{ phone: string; message: string }> = [];
    const mockSender: WhatsAppSenderFn = async (phone, message) => {
      sentMessages.push({ phone, message });
      return { provider: 'custom' };
    };

    const { store, server, baseUrl } = await startTestServer(mockSender);
    cleanups.push(
      () =>
        new Promise((resolve) => {
          server.close(async () => {
            await store.close();
            resolve();
          });
        }),
    );

    const setupRes = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'owner',
        password: '1111',
        whatsappNumber: '+91 98765 43210',
      }),
    });
    expect(setupRes.status).toBe(201);
    const oldCookie = setupRes.headers.get('set-cookie')?.split(';')[0] ?? '';

    const otpRes = await fetch(`${baseUrl}/api/auth/forgot-pin/send-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'owner' }),
    });
    expect(otpRes.status).toBe(200);
    const otpBody = await otpRes.json();
    expect(otpBody.maskedPhone).toContain('3210');
    expect(sentMessages).toHaveLength(1);
    expect(sentMessages[0].phone).toBe('919876543210');

    const match = sentMessages[0].message.match(/\b(\d{6})\b/);
    expect(match).not.toBeNull();
    const otp = match![1];

    // Cooldown prevents immediate resend
    const cooldownRes = await fetch(`${baseUrl}/api/auth/forgot-pin/send-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'owner' }),
    });
    expect(cooldownRes.status).toBe(400);

    // Wrong OTP fails
    const wrongVerify = await fetch(`${baseUrl}/api/auth/forgot-pin/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'owner',
        otp: '000000',
        newPassword: '2222',
      }),
    });
    expect(wrongVerify.status).toBe(400);

    // Correct OTP resets PIN and invalidates old session
    const okVerify = await fetch(`${baseUrl}/api/auth/forgot-pin/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'owner',
        otp,
        newPassword: '2222',
      }),
    });
    expect(okVerify.status).toBe(200);

    const oldSessRes = await fetch(`${baseUrl}/api/state`, {
      headers: { Cookie: oldCookie },
    });
    expect(oldSessRes.status).toBe(401);

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'owner', password: '2222' }),
    });
    expect(loginRes.status).toBe(200);
  });
});
