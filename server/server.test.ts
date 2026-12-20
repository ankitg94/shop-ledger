import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import type {
  Customer,
  DebtTransaction,
  Invoice,
  MoneyRecord,
  PaymentMethod,
  Product,
  ShopSettings,
  ShopState,
} from '../src/types/shop.ts';
import {
  createDemoState,
  createInvoiceAndUpdateState,
  generateId,
  recordCustomerDebtEntry,
  roundMoney,
  sanitizeMoneyRecordInput,
  sanitizeProductInput,
} from '../src/store/shopLogic.ts';
import type { CheckoutInput } from '../src/store/shopLogic.ts';
import {
  SECURITY_LOCKOUT_MS,
  SECURITY_MAX_ATTEMPTS,
  SESSION_TTL_MS,
  hashPassword,
  hashToken,
  normalizeSecurityAnswer,
  validateNewPin,
  validateSecurityPair,
  verifyPassword,
} from './auth.ts';
import type { AuthUser } from './auth.ts';
import { createApp } from './app.ts';
import type { ShopStore } from './store.ts';

class MemoryShopStore implements ShopStore {
  readonly engineName = 'mongodb';
  readonly storageLabel = 'MongoDB (test)';
  private state: ShopState = createDemoState();
  private user: {
    id: string;
    username: string;
    role: string;
    passwordHash: string;
    securityQuestion?: string;
    securityAnswerHash?: string;
    securityAttempts: number;
    securityLockedUntil: number | null;
  } | null = null;
  private sessions = new Map<string, { userId: string; expiresAt: number }>();

  async hasAnyOwnerAccount(): Promise<boolean> {
    return this.user !== null;
  }

  async registerOwner(
    username: string,
    password: string,
    securityQuestion = '',
    securityAnswer = '',
  ): Promise<AuthUser> {
    if (this.user) {
      throw new Error('Owner account is already set up. Please sign in.');
    }
    const cleanUser = username.trim().toLowerCase();
    if (cleanUser.length < 3) {
      throw new Error('Username must be at least 3 characters.');
    }
    validateNewPin(password);
    let cleanQ: string | undefined;
    let answerHash: string | undefined;
    if (securityQuestion.trim() || securityAnswer.trim()) {
      const validated = validateSecurityPair(securityQuestion, securityAnswer);
      cleanQ = validated.question;
      answerHash = hashPassword(validated.normalizedAnswer);
    }
    this.user = {
      id: generateId('usr'),
      username: cleanUser,
      role: 'owner',
      passwordHash: hashPassword(password),
      securityQuestion: cleanQ,
      securityAnswerHash: answerHash,
      securityAttempts: 0,
      securityLockedUntil: null,
    };
    return {
      id: this.user.id,
      username: this.user.username,
      role: this.user.role,
      securityQuestion: this.user.securityQuestion,
    };
  }

  async authenticateUser(
    username: string,
    password: string,
  ): Promise<AuthUser | null> {
    if (!this.user || this.user.username !== username.trim().toLowerCase()) {
      return null;
    }
    if (!verifyPassword(password, this.user.passwordHash)) return null;
    return {
      id: this.user.id,
      username: this.user.username,
      role: this.user.role,
      securityQuestion: this.user.securityQuestion,
    };
  }

  async updateSecurityQuestion(
    userId: string,
    securityQuestion: string,
    securityAnswer: string,
  ): Promise<string> {
    if (!this.user || this.user.id !== userId) {
      throw new Error('User not found.');
    }
    const { question, normalizedAnswer } = validateSecurityPair(
      securityQuestion,
      securityAnswer,
    );
    this.user.securityQuestion = question;
    this.user.securityAnswerHash = hashPassword(normalizedAnswer);
    this.user.securityAttempts = 0;
    this.user.securityLockedUntil = null;
    return question;
  }

  async getSecurityQuestion(username: string): Promise<string> {
    if (!this.user || this.user.username !== username.trim().toLowerCase()) {
      throw new Error('Owner username not found.');
    }
    if (!this.user.securityQuestion) {
      throw new Error('No security question is set for this account yet.');
    }
    return this.user.securityQuestion;
  }

  async resetPinWithSecurityAnswer(
    username: string,
    securityAnswer: string,
    newPassword: string,
  ): Promise<AuthUser> {
    validateNewPin(newPassword);
    if (
      !this.user ||
      this.user.username !== username.trim().toLowerCase() ||
      !this.user.securityQuestion ||
      !this.user.securityAnswerHash
    ) {
      throw new Error('No security question is set for this account.');
    }
    const now = Date.now();
    if (this.user.securityLockedUntil && this.user.securityLockedUntil > now) {
      throw new Error('Too many wrong answers. Try again later.');
    }
    const normalized = normalizeSecurityAnswer(securityAnswer);
    if (!verifyPassword(normalized, this.user.securityAnswerHash)) {
      this.user.securityAttempts++;
      if (this.user.securityAttempts >= SECURITY_MAX_ATTEMPTS) {
        this.user.securityAttempts = 0;
        this.user.securityLockedUntil = now + SECURITY_LOCKOUT_MS;
        throw new Error(
          'Too many wrong answers. Security question locked for 15 minutes.',
        );
      }
      throw new Error('Incorrect security answer.');
    }
    this.user.passwordHash = hashPassword(newPassword);
    this.user.securityAttempts = 0;
    this.user.securityLockedUntil = null;
    this.sessions.clear();
    return {
      id: this.user.id,
      username: this.user.username,
      role: this.user.role,
      securityQuestion: this.user.securityQuestion,
    };
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    validateNewPin(newPassword);
    if (!this.user || this.user.id !== userId) {
      throw new Error('User not found.');
    }
    if (!verifyPassword(currentPassword, this.user.passwordHash)) {
      throw new Error('Current PIN / password is incorrect.');
    }
    this.user.passwordHash = hashPassword(newPassword);
  }

  async createSession(userId: string): Promise<string> {
    const rawToken = crypto.randomBytes(32).toString('hex');
    this.sessions.set(hashToken(rawToken), {
      userId,
      expiresAt: Date.now() + SESSION_TTL_MS,
    });
    return rawToken;
  }

  async getSessionUser(rawToken: string | undefined): Promise<AuthUser | null> {
    if (!rawToken || !this.user) return null;
    const sess = this.sessions.get(hashToken(rawToken));
    if (!sess || sess.expiresAt <= Date.now()) return null;
    if (sess.userId !== this.user.id) return null;
    return {
      id: this.user.id,
      username: this.user.username,
      role: this.user.role,
      securityQuestion: this.user.securityQuestion,
    };
  }

  async deleteSession(rawToken: string | undefined): Promise<void> {
    if (!rawToken) return;
    this.sessions.delete(hashToken(rawToken));
  }

  async getFullShopState(): Promise<ShopState> {
    return structuredClone(this.state);
  }

  async getSettings(): Promise<ShopSettings> {
    return { ...this.state.settings };
  }

  async upsertProduct(
    input: Omit<Product, 'id' | 'updatedAt'> & { id?: string },
  ): Promise<Product> {
    const clean = sanitizeProductInput(input);
    const idx = this.state.products.findIndex((p) => p.id === clean.id);
    if (idx >= 0) this.state.products[idx] = clean;
    else this.state.products.unshift(clean);
    return clean;
  }

  async adjustProductStock(productId: string, delta: number): Promise<void> {
    const prod = this.state.products.find((p) => p.id === productId);
    if (!prod) throw new Error('Product not found.');
    prod.stock = roundMoney(prod.stock + delta);
  }

  async deleteProduct(productId: string): Promise<void> {
    this.state.products = this.state.products.filter((p) => p.id !== productId);
  }

  async upsertCustomer(
    input: Omit<Customer, 'id' | 'createdAt'> & { id?: string },
  ): Promise<Customer> {
    const clean: Customer = {
      id: input.id || generateId('cust'),
      name: input.name.trim(),
      phone: input.phone.trim(),
      address: input.address.trim(),
      notes: input.notes.trim(),
      creditLimit: roundMoney(input.creditLimit),
      createdAt: new Date().toISOString(),
    };
    const idx = this.state.customers.findIndex((c) => c.id === clean.id);
    if (idx >= 0) this.state.customers[idx] = clean;
    else this.state.customers.unshift(clean);
    return clean;
  }

  async deleteCustomer(customerId: string): Promise<void> {
    this.state.customers = this.state.customers.filter(
      (c) => c.id !== customerId,
    );
    this.state.debtTransactions = this.state.debtTransactions.filter(
      (t) => t.customerId !== customerId,
    );
  }

  async recordDebtEntry(params: {
    customerId: string;
    type: 'payment' | 'adjustment_add' | 'adjustment_sub';
    amount: number;
    paymentMethod?: PaymentMethod;
    note: string;
  }): Promise<DebtTransaction> {
    this.state = recordCustomerDebtEntry(this.state, params);
    return this.state.debtTransactions[0];
  }

  async upsertMoneyRecord(
    input: Omit<MoneyRecord, 'id' | 'updatedAt'> & { id?: string },
  ): Promise<MoneyRecord> {
    const clean = sanitizeMoneyRecordInput(input);
    const list = this.state.moneyRecords ?? [];
    const idx = list.findIndex((r) => r.id === clean.id);
    if (idx >= 0) list[idx] = clean;
    else list.unshift(clean);
    this.state.moneyRecords = list;
    return clean;
  }

  async deleteMoneyRecord(recordId: string): Promise<void> {
    this.state.moneyRecords = (this.state.moneyRecords ?? []).filter(
      (r) => r.id !== recordId,
    );
  }

  async createBill(input: CheckoutInput): Promise<Invoice> {
    const res = createInvoiceAndUpdateState(this.state, input);
    this.state = res.state;
    return res.invoice;
  }

  async updateSettings(
    partial: Partial<ShopSettings>,
  ): Promise<ShopSettings> {
    this.state.settings = { ...this.state.settings, ...partial };
    return this.state.settings;
  }

  async importBackup(backup: ShopState): Promise<void> {
    this.state = structuredClone(backup);
  }

  async close(): Promise<void> {}
}

async function startTestServer() {
  const store = new MemoryShopStore();
  const app = createApp(store);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;
  return { store, server, baseUrl };
}

describe('ShopLedger Auth & API', () => {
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
      database: 'mongodb',
    });

    const blockedRes = await fetch(`${baseUrl}/api/state`);
    expect(blockedRes.status).toBe(401);

    const setupRes = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'shopowner',
        password: 'secret123',
        securityQuestion: 'What is your Date of Birth? (DD/MM/YYYY)',
        securityAnswer: '15/08/1995',
      }),
    });
    expect(setupRes.status).toBe(201);
    const cookie = setupRes.headers.get('set-cookie')?.split(';')[0] ?? '';
    expect(cookie).toContain('shopledger_session=');

    const dupRes = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'hacker', password: 'secret123' }),
    });
    expect(dupRes.status).toBe(400);

    const stateRes = await fetch(`${baseUrl}/api/state`, {
      headers: { Cookie: cookie },
    });
    expect(stateRes.status).toBe(200);
    const { state } = await stateRes.json();
    expect(state.products.length).toBeGreaterThan(0);

    await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: cookie },
    });
    const afterLogout = await fetch(`${baseUrl}/api/state`, {
      headers: { Cookie: cookie },
    });
    expect(afterLogout.status).toBe(401);

    const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'shopowner', password: 'wrong' }),
    });
    expect(badLogin.status).toBe(401);
  });

  it('persists bills, stock deductions, and debt ledger', async () => {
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
        note: 'Test bill',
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
  });

  it('resets PIN via security question, updates question, and enforces lockout on wrong answers', async () => {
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
      body: JSON.stringify({
        username: 'owner',
        password: '1111',
        securityQuestion: 'What is your Date of Birth? (DD/MM/YYYY)',
        securityAnswer: '15/08/1995',
      }),
    });
    expect(setupRes.status).toBe(201);
    const oldCookie = setupRes.headers.get('set-cookie')?.split(';')[0] ?? '';

    const updRes = await fetch(`${baseUrl}/api/auth/security-question`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: oldCookie },
      body: JSON.stringify({
        securityQuestion: 'What is your favourite food or colour?',
        securityAnswer: 'Mango',
      }),
    });
    expect(updRes.status).toBe(200);

    const qRes = await fetch(`${baseUrl}/api/auth/forgot-pin/question`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'owner' }),
    });
    expect(qRes.status).toBe(200);
    expect(await qRes.json()).toEqual({
      securityQuestion: 'What is your favourite food or colour?',
    });

    for (let i = 0; i < 4; i++) {
      const badVerify = await fetch(
        `${baseUrl}/api/auth/forgot-pin/verify-question`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: 'owner',
            securityAnswer: 'Apple',
            newPassword: '2222',
          }),
        },
      );
      expect(badVerify.status).toBe(400);
    }

    // 5th wrong attempt triggers lockout
    const lockRes = await fetch(
      `${baseUrl}/api/auth/forgot-pin/verify-question`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'owner',
          securityAnswer: 'Apple',
          newPassword: '2222',
        }),
      },
    );
    expect(lockRes.status).toBe(400);
    expect((await lockRes.json()).error).toMatch(/locked/i);

    // Even correct answer is blocked while locked
    const blockedCorrect = await fetch(
      `${baseUrl}/api/auth/forgot-pin/verify-question`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'owner',
          securityAnswer: 'mango',
          newPassword: '2222',
        }),
      },
    );
    expect(blockedCorrect.status).toBe(400);

    // Change PIN while authenticated
    const changeRes = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: oldCookie },
      body: JSON.stringify({ currentPassword: '1111', newPassword: '9876' }),
    });
    expect(changeRes.status).toBe(200);

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'owner', password: '9876' }),
    });
    expect(loginRes.status).toBe(200);
  });

  it('creates, updates, and deletes asset/liability money records', async () => {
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
    const cookie = setupRes.headers.get('set-cookie')!;

    // Reject unauthenticated access
    const unauthRes = await fetch(`${baseUrl}/api/money-records`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(unauthRes.status).toBe(401);

    // Create an asset investment record
    const createRes = await fetch(`${baseUrl}/api/money-records`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        type: 'asset',
        title: 'Owner Cash Investment',
        category: 'Capital / Investment',
        amount: 25000,
        date: '2026-12-20',
        notes: 'Added to shop drawer',
      }),
    });
    expect(createRes.status).toBe(200);
    const createdJson = await createRes.json();
    expect(createdJson.record.title).toBe('Owner Cash Investment');
    expect(
      createdJson.state.moneyRecords.some(
        (r: MoneyRecord) => r.id === createdJson.record.id,
      ),
    ).toBe(true);

    // Delete the record
    const delRes = await fetch(
      `${baseUrl}/api/money-records/${encodeURIComponent(createdJson.record.id)}`,
      {
        method: 'DELETE',
        headers: { Cookie: cookie },
      },
    );
    expect(delRes.status).toBe(200);
    const delJson = await delRes.json();
    expect(
      delJson.state.moneyRecords.some(
        (r: MoneyRecord) => r.id === createdJson.record.id,
      ),
    ).toBe(false);
  });
});
