import crypto from 'node:crypto';
import { MongoClient } from 'mongodb';
import type { ClientSession, Collection, Db } from 'mongodb';
import type {
  Customer,
  DebtTransaction,
  Invoice,
  InvoiceItem,
  PaymentMethod,
  Product,
  ShopSettings,
  ShopState,
} from '../src/types/shop.ts';
import {
  DEFAULT_SETTINGS,
  STORE_VERSION,
  calculateCheckoutTotals,
  createDemoState,
  generateId,
  roundMoney,
} from '../src/store/shopLogic.ts';
import type { CheckoutInput } from '../src/store/shopLogic.ts';
import {
  SECURITY_LOCKOUT_MS,
  SECURITY_MAX_ATTEMPTS,
  SESSION_TTL_MS,
  generateRecoveryCode,
  hashPassword,
  hashToken,
  matchesEnvResetCode,
  normalizeRecoveryCode,
  normalizeSecurityAnswer,
  validateNewPin,
  validateSecurityPair,
  verifyPassword,
} from './auth.ts';
import type { AuthUser } from './auth.ts';
import type { ShopStore } from './store.ts';

interface MongoUserDoc extends AuthUser {
  passwordHash: string;
  recoveryCodeHash?: string;
  securityQuestion?: string;
  securityAnswerHash?: string;
  securityAttempts?: number;
  securityLockedUntil?: string | null;
  createdAt: string;
}

interface MongoSessionDoc {
  tokenHash: string;
  userId: string;
  expiresAt: Date;
  createdAt: string;
}

interface MongoSettingsDoc extends ShopSettings {
  key: 'singleton';
}

function stripMongoId<T extends object>(doc: T & { _id?: unknown }): T {
  const copy = { ...doc };
  delete copy._id;
  return copy;
}

export class MongoShopStore implements ShopStore {
  readonly engineName = 'mongodb' as const;
  readonly storageLabel: string;
  private readonly client: MongoClient;
  private readonly db: Db;

  private constructor(client: MongoClient, dbName: string) {
    this.client = client;
    this.db = client.db(dbName);
    this.storageLabel = `MongoDB (${dbName})`;
  }

  static async connect(
    uri: string,
    dbName = 'shopledger',
  ): Promise<MongoShopStore> {
    const client = new MongoClient(uri);
    await client.connect();
    const store = new MongoShopStore(client, dbName);
    await store.initIndexesAndSeed();
    return store;
  }

  private get users(): Collection<MongoUserDoc> {
    return this.db.collection<MongoUserDoc>('users');
  }

  private get sessions(): Collection<MongoSessionDoc> {
    return this.db.collection<MongoSessionDoc>('sessions');
  }

  private get settingsCol(): Collection<MongoSettingsDoc> {
    return this.db.collection<MongoSettingsDoc>('settings');
  }

  private get products(): Collection<Product> {
    return this.db.collection<Product>('products');
  }

  private get customers(): Collection<Customer> {
    return this.db.collection<Customer>('customers');
  }

  private get invoices(): Collection<Invoice> {
    return this.db.collection<Invoice>('invoices');
  }

  private get debtTransactions(): Collection<DebtTransaction> {
    return this.db.collection<DebtTransaction>('debt_transactions');
  }

  private async initIndexesAndSeed(): Promise<void> {
    await Promise.all([
      this.users.createIndex({ username: 1 }, { unique: true }),
      this.sessions.createIndex({ tokenHash: 1 }, { unique: true }),
      this.sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      this.settingsCol.createIndex({ key: 1 }, { unique: true }),
      this.products.createIndex({ id: 1 }, { unique: true }),
      this.customers.createIndex({ id: 1 }, { unique: true }),
      this.invoices.createIndex({ id: 1 }, { unique: true }),
      this.invoices.createIndex({ createdAt: -1 }),
      this.debtTransactions.createIndex({ id: 1 }, { unique: true }),
      this.debtTransactions.createIndex({ customerId: 1, createdAt: -1 }),
    ]);

    const existing = await this.settingsCol.findOne({ key: 'singleton' });
    if (!existing) {
      await this.importBackup(createDemoState());
    }
  }

  async hasAnyOwnerAccount(): Promise<boolean> {
    const doc = await this.users.findOne({}, { projection: { id: 1 } });
    return Boolean(doc);
  }

  async registerOwner(
    username: string,
    password: string,
    securityQuestion = '',
    securityAnswer = '',
  ): Promise<{ user: AuthUser; recoveryCode: string }> {
    if (await this.hasAnyOwnerAccount()) {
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

    const recoveryCode = generateRecoveryCode();
    const user: AuthUser = {
      id: generateId('usr'),
      username: cleanUser,
      role: 'owner',
      hasRecoveryCode: true,
      securityQuestion: cleanQ,
    };

    await this.users.insertOne({
      ...user,
      passwordHash: hashPassword(password),
      recoveryCodeHash: hashPassword(recoveryCode),
      securityQuestion: cleanQ,
      securityAnswerHash: answerHash,
      securityAttempts: 0,
      createdAt: new Date().toISOString(),
    });

    return { user, recoveryCode };
  }

  async authenticateUser(
    username: string,
    password: string,
  ): Promise<AuthUser | null> {
    const cleanUser = username.trim().toLowerCase();
    const doc = await this.users.findOne({ username: cleanUser });
    if (!doc) return null;
    if (!verifyPassword(password, doc.passwordHash)) return null;
    return {
      id: doc.id,
      username: doc.username,
      role: doc.role,
      hasRecoveryCode: Boolean(doc.recoveryCodeHash),
      securityQuestion: doc.securityQuestion,
    };
  }

  async updateSecurityQuestion(
    userId: string,
    securityQuestion: string,
    securityAnswer: string,
  ): Promise<string> {
    const { question, normalizedAnswer } = validateSecurityPair(
      securityQuestion,
      securityAnswer,
    );
    const res = await this.users.updateOne(
      { id: userId },
      {
        $set: {
          securityQuestion: question,
          securityAnswerHash: hashPassword(normalizedAnswer),
          securityAttempts: 0,
          securityLockedUntil: null,
        },
      },
    );
    if (res.matchedCount === 0) {
      throw new Error('User not found.');
    }
    return question;
  }

  async getSecurityQuestion(username: string): Promise<string> {
    const cleanUser = username.trim().toLowerCase();
    const doc = await this.users.findOne({ username: cleanUser });
    if (!doc) {
      throw new Error('Owner username not found.');
    }
    if (!doc.securityQuestion) {
      throw new Error(
        'No security question is set for this account yet. Use the Recovery Code tab (or set OWNER_RESET_CODE on Render).',
      );
    }
    return doc.securityQuestion;
  }

  async resetPinWithSecurityAnswer(
    username: string,
    securityAnswer: string,
    newPassword: string,
  ): Promise<AuthUser> {
    validateNewPin(newPassword);
    const cleanUser = username.trim().toLowerCase();
    const doc = await this.users.findOne({ username: cleanUser });
    if (!doc || !doc.securityQuestion || !doc.securityAnswerHash) {
      throw new Error(
        'No security question is set for this account. Use Recovery Code instead.',
      );
    }

    const now = Date.now();
    if (doc.securityLockedUntil) {
      const lockedUntil = new Date(doc.securityLockedUntil).getTime();
      if (lockedUntil > now) {
        const mins = Math.ceil((lockedUntil - now) / 60000);
        throw new Error(
          `Too many wrong answers. Try again in ${mins} minute(s) or use Recovery Code.`,
        );
      }
    }

    const normalized = normalizeSecurityAnswer(securityAnswer);
    if (!verifyPassword(normalized, doc.securityAnswerHash)) {
      const nextAttempts = (doc.securityAttempts ?? 0) + 1;
      if (nextAttempts >= SECURITY_MAX_ATTEMPTS) {
        const lockedUntil = new Date(now + SECURITY_LOCKOUT_MS).toISOString();
        await this.users.updateOne(
          { id: doc.id },
          {
            $set: {
              securityAttempts: 0,
              securityLockedUntil: lockedUntil,
            },
          },
        );
        throw new Error(
          'Too many wrong answers. Security question locked for 15 minutes.',
        );
      }
      await this.users.updateOne(
        { id: doc.id },
        { $set: { securityAttempts: nextAttempts } },
      );
      throw new Error('Incorrect security answer.');
    }

    await this.users.updateOne(
      { id: doc.id },
      {
        $set: {
          passwordHash: hashPassword(newPassword),
          securityAttempts: 0,
          securityLockedUntil: null,
        },
      },
    );
    await this.sessions.deleteMany({ userId: doc.id });

    return {
      id: doc.id,
      username: doc.username,
      role: doc.role,
      hasRecoveryCode: Boolean(doc.recoveryCodeHash),
      securityQuestion: doc.securityQuestion,
    };
  }

  async regenerateRecoveryCode(userId: string): Promise<string> {
    const recoveryCode = generateRecoveryCode();
    const res = await this.users.updateOne(
      { id: userId },
      { $set: { recoveryCodeHash: hashPassword(recoveryCode) } },
    );
    if (res.matchedCount === 0) {
      throw new Error('User not found.');
    }
    return recoveryCode;
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    validateNewPin(newPassword);
    const doc = await this.users.findOne({ id: userId });
    if (!doc) {
      throw new Error('User not found.');
    }
    if (!verifyPassword(currentPassword, doc.passwordHash)) {
      throw new Error('Current PIN / password is incorrect.');
    }
    await this.users.updateOne(
      { id: userId },
      { $set: { passwordHash: hashPassword(newPassword) } },
    );
  }

  async resetPasswordWithRecovery(
    username: string,
    recoveryOrMasterCode: string,
    newPassword: string,
  ): Promise<{ user: AuthUser; newRecoveryCode: string }> {
    validateNewPin(newPassword);
    const cleanUser = username.trim().toLowerCase();
    const doc = await this.users.findOne({ username: cleanUser });
    if (!doc) {
      throw new Error('Invalid username or recovery code.');
    }

    const normalized = normalizeRecoveryCode(recoveryOrMasterCode);
    const matchesUserRecovery =
      Boolean(doc.recoveryCodeHash) &&
      verifyPassword(normalized, doc.recoveryCodeHash!);
    const matchesMaster = matchesEnvResetCode(recoveryOrMasterCode);

    if (!matchesUserRecovery && !matchesMaster) {
      throw new Error('Invalid username or recovery code.');
    }

    const newRecoveryCode = generateRecoveryCode();
    await this.users.updateOne(
      { id: doc.id },
      {
        $set: {
          passwordHash: hashPassword(newPassword),
          recoveryCodeHash: hashPassword(newRecoveryCode),
        },
      },
    );
    await this.sessions.deleteMany({ userId: doc.id });

    return {
      user: {
        id: doc.id,
        username: doc.username,
        role: doc.role,
        hasRecoveryCode: true,
        securityQuestion: doc.securityQuestion,
      },
      newRecoveryCode,
    };
  }

  async createSession(userId: string): Promise<string> {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashToken(rawToken);
    const now = Date.now();
    await this.sessions.insertOne({
      tokenHash,
      userId,
      expiresAt: new Date(now + SESSION_TTL_MS),
      createdAt: new Date(now).toISOString(),
    });
    return rawToken;
  }

  async getSessionUser(rawToken: string | undefined): Promise<AuthUser | null> {
    if (!rawToken) return null;
    const tokenHash = hashToken(rawToken);
    const sess = await this.sessions.findOne({ tokenHash });
    if (!sess) return null;
    if (sess.expiresAt.getTime() <= Date.now()) {
      await this.sessions.deleteOne({ tokenHash });
      return null;
    }
    const user = await this.users.findOne({ id: sess.userId });
    if (!user) return null;
    return {
      id: user.id,
      username: user.username,
      role: user.role,
      hasRecoveryCode: Boolean(user.recoveryCodeHash),
      securityQuestion: user.securityQuestion,
    };
  }

  async deleteSession(rawToken: string | undefined): Promise<void> {
    if (!rawToken) return;
    await this.sessions.deleteOne({ tokenHash: hashToken(rawToken) });
  }

  async getSettings(session?: ClientSession): Promise<ShopSettings> {
    const doc = await this.settingsCol.findOne(
      { key: 'singleton' },
      { session },
    );
    if (!doc) return { ...DEFAULT_SETTINGS };
    const clean = stripMongoId(doc);
    return {
      shopName: clean.shopName,
      shopPhone: clean.shopPhone,
      shopAddress: clean.shopAddress,
      currencySymbol: clean.currencySymbol,
      defaultTaxPercent: clean.defaultTaxPercent,
      taxLabel: clean.taxLabel,
      receiptFooter: clean.receiptFooter,
      nextInvoiceNumber: clean.nextInvoiceNumber,
    };
  }

  async getFullShopState(): Promise<ShopState> {
    const [settings, products, customers, debtTransactions, invoices] =
      await Promise.all([
        this.getSettings(),
        this.products.find({}).sort({ updatedAt: -1 }).toArray(),
        this.customers.find({}).sort({ createdAt: -1 }).toArray(),
        this.debtTransactions.find({}).sort({ createdAt: -1 }).toArray(),
        this.invoices.find({}).sort({ createdAt: -1 }).toArray(),
      ]);

    return {
      version: STORE_VERSION,
      settings,
      products: products.map(stripMongoId),
      customers: customers.map(stripMongoId),
      debtTransactions: debtTransactions.map(stripMongoId),
      invoices: invoices.map(stripMongoId),
    };
  }

  async upsertProduct(
    input: Omit<Product, 'id' | 'updatedAt'> & { id?: string },
  ): Promise<Product> {
    if (!input.name || !input.name.trim()) {
      throw new Error('Product name is required.');
    }
    const clean: Product = {
      id: input.id || generateId('prod'),
      name: input.name.trim(),
      sku: (input.sku ?? '').trim(),
      category: (input.category ?? '').trim() || 'General',
      unit: (input.unit ?? '').trim() || 'pcs',
      costPrice: Math.max(0, roundMoney(Number(input.costPrice) || 0)),
      sellingPrice: Math.max(0, roundMoney(Number(input.sellingPrice) || 0)),
      stock: roundMoney(Number(input.stock) || 0),
      lowStockThreshold: Math.max(
        0,
        roundMoney(Number(input.lowStockThreshold) || 0),
      ),
      updatedAt: new Date().toISOString(),
    };

    await this.products.updateOne(
      { id: clean.id },
      { $set: clean },
      { upsert: true },
    );
    return clean;
  }

  async adjustProductStock(productId: string, delta: number): Promise<void> {
    const existing = await this.products.findOne({ id: productId });
    if (!existing) {
      throw new Error('Product not found.');
    }
    const nextStock = roundMoney(Number(existing.stock) + delta);
    await this.products.updateOne(
      { id: productId },
      { $set: { stock: nextStock, updatedAt: new Date().toISOString() } },
    );
  }

  async deleteProduct(productId: string): Promise<void> {
    await this.products.deleteOne({ id: productId });
  }

  async upsertCustomer(
    input: Omit<Customer, 'id' | 'createdAt'> & { id?: string },
  ): Promise<Customer> {
    if (!input.name || !input.name.trim()) {
      throw new Error('Customer name is required.');
    }
    const existing = input.id
      ? await this.customers.findOne({ id: input.id })
      : null;

    const clean: Customer = {
      id: input.id || generateId('cust'),
      name: input.name.trim(),
      phone: (input.phone ?? '').trim(),
      address: (input.address ?? '').trim(),
      notes: (input.notes ?? '').trim(),
      creditLimit: Math.max(0, roundMoney(Number(input.creditLimit) || 0)),
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };

    await this.customers.updateOne(
      { id: clean.id },
      { $set: clean },
      { upsert: true },
    );
    return clean;
  }

  async deleteCustomer(customerId: string): Promise<void> {
    await Promise.all([
      this.customers.deleteOne({ id: customerId }),
      this.debtTransactions.deleteMany({ customerId }),
    ]);
  }

  async recordDebtEntry(params: {
    customerId: string;
    type: 'payment' | 'adjustment_add' | 'adjustment_sub';
    amount: number;
    paymentMethod?: PaymentMethod;
    note: string;
  }): Promise<DebtTransaction> {
    const customer = await this.customers.findOne({ id: params.customerId });
    if (!customer) {
      throw new Error('Customer not found.');
    }
    const cleanAmount = roundMoney(Number(params.amount));
    if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
      throw new Error('Amount must be greater than zero.');
    }

    const tx: DebtTransaction = {
      id: generateId('tx'),
      customerId: params.customerId,
      type: params.type,
      amount: cleanAmount,
      paymentMethod:
        params.type === 'payment' ? params.paymentMethod ?? 'Cash' : undefined,
      note:
        (params.note ?? '').trim() ||
        (params.type === 'payment'
          ? 'Payment received'
          : params.type === 'adjustment_add'
            ? 'Manual credit added'
            : 'Manual credit waived'),
      createdAt: new Date().toISOString(),
    };

    await this.debtTransactions.insertOne({ ...tx });
    return tx;
  }

  private async executeCreateBill(
    input: CheckoutInput,
    session?: ClientSession,
  ): Promise<Invoice> {
    const settings = await this.getSettings(session);
    const productIds = input.items.map((l) => l.productId);
    const foundProducts = await this.products
      .find({ id: { $in: productIds } }, { session })
      .toArray();
    const productMap = new Map(foundProducts.map((p) => [p.id, p]));

    const invoiceItems: InvoiceItem[] = [];
    for (const line of input.items) {
      const product = productMap.get(line.productId);
      if (!product) {
        throw new Error('Selected product was not found in inventory.');
      }
      if (!Number.isFinite(line.qty) || line.qty <= 0) {
        throw new Error(`Invalid quantity for ${product.name}.`);
      }

      const unitPrice =
        line.unitPrice !== undefined && Number.isFinite(line.unitPrice)
          ? Math.max(0, roundMoney(line.unitPrice))
          : product.sellingPrice;

      invoiceItems.push({
        productId: product.id,
        name: product.name,
        sku: product.sku,
        unit: product.unit,
        qty: roundMoney(line.qty),
        unitPrice,
        costPrice: product.costPrice,
        lineTotal: roundMoney(line.qty * unitPrice),
      });
    }

    const totals = calculateCheckoutTotals(
      invoiceItems,
      input.discount,
      input.taxPercent,
      input.amountPaid,
    );

    let customerName = 'Walk-in Customer';
    if (input.customerId) {
      const customer = await this.customers.findOne(
        { id: input.customerId },
        { session },
      );
      if (!customer) {
        throw new Error('Selected customer not found.');
      }
      customerName = customer.name;
    }

    if (totals.amountDue > 0 && !input.customerId) {
      throw new Error(
        'Select a customer to record unpaid/Udhar balance on this bill.',
      );
    }

    const now = new Date().toISOString();
    const invoiceNumber = `INV-${settings.nextInvoiceNumber}`;
    const invoice: Invoice = {
      id: generateId('inv'),
      invoiceNumber,
      customerId: input.customerId || undefined,
      customerName,
      items: invoiceItems,
      subtotal: totals.subtotal,
      discount: totals.discount,
      taxPercent: Math.max(0, input.taxPercent),
      taxAmount: totals.taxAmount,
      total: totals.total,
      amountPaid: totals.amountPaid,
      amountDue: totals.amountDue,
      paymentMode: input.paymentMode,
      status: totals.status,
      note: (input.note ?? '').trim(),
      createdAt: now,
    };

    await this.invoices.insertOne({ ...invoice }, { session });

    const qtyByProduct = new Map<string, number>();
    for (const item of invoiceItems) {
      qtyByProduct.set(
        item.productId,
        roundMoney((qtyByProduct.get(item.productId) ?? 0) + item.qty),
      );
    }

    for (const [productId, sold] of qtyByProduct.entries()) {
      const prod = productMap.get(productId)!;
      await this.products.updateOne(
        { id: productId },
        {
          $set: {
            stock: roundMoney(prod.stock - sold),
            updatedAt: now,
          },
        },
        { session },
      );
    }

    if (totals.amountDue > 0 && input.customerId) {
      await this.debtTransactions.insertOne(
        {
          id: generateId('tx'),
          customerId: input.customerId,
          type: 'credit_sale',
          amount: totals.amountDue,
          note: `Due from ${invoiceNumber}`,
          invoiceId: invoice.id,
          invoiceNumber,
          createdAt: now,
        },
        { session },
      );
    }

    await this.settingsCol.updateOne(
      { key: 'singleton' },
      { $inc: { nextInvoiceNumber: 1 } },
      { session },
    );

    return invoice;
  }

  async createBill(input: CheckoutInput): Promise<Invoice> {
    if (!Array.isArray(input.items) || input.items.length === 0) {
      throw new Error('Add at least one item to generate a bill.');
    }

    const session = this.client.startSession();
    try {
      let createdInvoice: Invoice | null = null;
      await session.withTransaction(async () => {
        createdInvoice = await this.executeCreateBill(input, session);
      });
      return createdInvoice!;
    } catch (err) {
      // Standalone single-node MongoDB (non-replica set) throws code 20 / IllegalOperation on transactions
      const msg = err instanceof Error ? err.message : '';
      if (
        msg.includes('Transaction numbers are only allowed') ||
        msg.includes('replica set')
      ) {
        return this.executeCreateBill(input);
      }
      throw err;
    } finally {
      await session.endSession();
    }
  }

  async updateSettings(
    partial: Partial<ShopSettings>,
  ): Promise<ShopSettings> {
    const current = await this.getSettings();
    const next: ShopSettings = {
      ...current,
      ...partial,
      defaultTaxPercent: Math.max(
        0,
        Number(partial.defaultTaxPercent ?? current.defaultTaxPercent) || 0,
      ),
      nextInvoiceNumber: Math.max(
        1,
        Math.floor(
          Number(partial.nextInvoiceNumber ?? current.nextInvoiceNumber) ||
            1001,
        ),
      ),
    };

    await this.settingsCol.updateOne(
      { key: 'singleton' },
      { $set: { key: 'singleton', ...next } },
      { upsert: true },
    );

    return next;
  }

  async importBackup(backup: ShopState): Promise<void> {
    await Promise.all([
      this.debtTransactions.deleteMany({}),
      this.invoices.deleteMany({}),
      this.customers.deleteMany({}),
      this.products.deleteMany({}),
    ]);

    await this.updateSettings(backup.settings);

    if (backup.products.length > 0) {
      await this.products.insertMany(backup.products.map((p) => ({ ...p })));
    }
    if (backup.customers.length > 0) {
      await this.customers.insertMany(backup.customers.map((c) => ({ ...c })));
    }
    if (backup.invoices.length > 0) {
      await this.invoices.insertMany(backup.invoices.map((i) => ({ ...i })));
    }
    if (backup.debtTransactions.length > 0) {
      await this.debtTransactions.insertMany(
        backup.debtTransactions.map((t) => ({ ...t })),
      );
    }
  }

  async close(): Promise<void> {
    await this.client.close();
  }
}
