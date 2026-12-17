import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { SqliteShopStore } from './sqliteStore.ts';
import { createApp } from './app.ts';

async function startTestServer() {
  const store = new SqliteShopStore(':memory:');
  const app = createApp(store);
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
});
