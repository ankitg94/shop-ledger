import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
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

export const DEFAULT_DB_PATH = path.resolve(process.cwd(), 'data', 'shop.db');

export function openDatabase(dbPath: string = DEFAULT_DB_PATH): DatabaseSync {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  initSchema(db);
  return db;
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      recovery_code_hash TEXT,
      whatsapp_number TEXT,
      otp_hash TEXT,
      otp_expires_at TEXT,
      otp_attempts INTEGER NOT NULL DEFAULT 0,
      otp_sent_at TEXT,
      role TEXT NOT NULL DEFAULT 'owner',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      shop_name TEXT NOT NULL,
      shop_phone TEXT NOT NULL,
      shop_address TEXT NOT NULL,
      currency_symbol TEXT NOT NULL,
      default_tax_percent REAL NOT NULL,
      tax_label TEXT NOT NULL,
      receipt_footer TEXT NOT NULL,
      next_invoice_number INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      sku TEXT NOT NULL,
      category TEXT NOT NULL,
      unit TEXT NOT NULL,
      cost_price REAL NOT NULL,
      selling_price REAL NOT NULL,
      stock REAL NOT NULL,
      low_stock_threshold REAL NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      address TEXT NOT NULL,
      notes TEXT NOT NULL,
      credit_limit REAL NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY,
      invoice_number TEXT UNIQUE NOT NULL,
      customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
      customer_name TEXT NOT NULL,
      subtotal REAL NOT NULL,
      discount REAL NOT NULL,
      tax_percent REAL NOT NULL,
      tax_amount REAL NOT NULL,
      total REAL NOT NULL,
      amount_paid REAL NOT NULL,
      amount_due REAL NOT NULL,
      payment_mode TEXT NOT NULL,
      status TEXT NOT NULL,
      note TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS invoice_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
      product_id TEXT NOT NULL,
      name TEXT NOT NULL,
      sku TEXT NOT NULL,
      unit TEXT NOT NULL,
      qty REAL NOT NULL,
      unit_price REAL NOT NULL,
      cost_price REAL NOT NULL,
      line_total REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS debt_transactions (
      id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK (type IN ('credit_sale', 'payment', 'adjustment_add', 'adjustment_sub')),
      amount REAL NOT NULL CHECK (amount > 0),
      note TEXT NOT NULL,
      invoice_id TEXT REFERENCES invoices(id) ON DELETE SET NULL,
      invoice_number TEXT,
      payment_method TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_debt_customer ON debt_transactions(customer_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_invoices_created ON invoices(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_invoice_items_inv ON invoice_items(invoice_id);
  `);

  const userCols = db
    .prepare("PRAGMA table_info('users')")
    .all() as Array<{ name: string }>;
  const colNames = new Set(userCols.map((c) => c.name));
  if (!colNames.has('recovery_code_hash')) {
    db.exec('ALTER TABLE users ADD COLUMN recovery_code_hash TEXT;');
  }
  if (!colNames.has('whatsapp_number')) {
    db.exec('ALTER TABLE users ADD COLUMN whatsapp_number TEXT;');
  }
  if (!colNames.has('otp_hash')) {
    db.exec('ALTER TABLE users ADD COLUMN otp_hash TEXT;');
  }
  if (!colNames.has('otp_expires_at')) {
    db.exec('ALTER TABLE users ADD COLUMN otp_expires_at TEXT;');
  }
  if (!colNames.has('otp_attempts')) {
    db.exec('ALTER TABLE users ADD COLUMN otp_attempts INTEGER NOT NULL DEFAULT 0;');
  }
  if (!colNames.has('otp_sent_at')) {
    db.exec('ALTER TABLE users ADD COLUMN otp_sent_at TEXT;');
  }

  const existingSettings = db
    .prepare('SELECT id FROM settings WHERE id = 1')
    .get();
  if (!existingSettings) {
    // Seed realistic starter shop data on initial DB creation
    const demo = createDemoState();
    importBackupIntoDb(db, demo);
  }
}

export function runInTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // Ignore rollback errors if transaction already aborted
    }
    throw err;
  }
}

export function getSettingsFromDb(db: DatabaseSync): ShopSettings {
  const row = db
    .prepare(
      `SELECT shop_name, shop_phone, shop_address, currency_symbol,
              default_tax_percent, tax_label, receipt_footer, next_invoice_number
       FROM settings WHERE id = 1`,
    )
    .get() as Record<string, unknown> | undefined;

  if (!row) return { ...DEFAULT_SETTINGS };
  return {
    shopName: String(row.shop_name),
    shopPhone: String(row.shop_phone),
    shopAddress: String(row.shop_address),
    currencySymbol: String(row.currency_symbol),
    defaultTaxPercent: Number(row.default_tax_percent),
    taxLabel: String(row.tax_label),
    receiptFooter: String(row.receipt_footer),
    nextInvoiceNumber: Number(row.next_invoice_number),
  };
}

export function getFullShopState(db: DatabaseSync): ShopState {
  const settings = getSettingsFromDb(db);

  const productRows = db
    .prepare(
      `SELECT id, name, sku, category, unit, cost_price, selling_price,
              stock, low_stock_threshold, updated_at
       FROM products ORDER BY updated_at DESC`,
    )
    .all() as Array<Record<string, unknown>>;

  const products: Product[] = productRows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    sku: String(r.sku),
    category: String(r.category),
    unit: String(r.unit),
    costPrice: Number(r.cost_price),
    sellingPrice: Number(r.selling_price),
    stock: Number(r.stock),
    lowStockThreshold: Number(r.low_stock_threshold),
    updatedAt: String(r.updated_at),
  }));

  const customerRows = db
    .prepare(
      `SELECT id, name, phone, address, notes, credit_limit, created_at
       FROM customers ORDER BY created_at DESC`,
    )
    .all() as Array<Record<string, unknown>>;

  const customers: Customer[] = customerRows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    phone: String(r.phone),
    address: String(r.address),
    notes: String(r.notes),
    creditLimit: Number(r.credit_limit),
    createdAt: String(r.created_at),
  }));

  const debtRows = db
    .prepare(
      `SELECT id, customer_id, type, amount, note, invoice_id, invoice_number,
              payment_method, created_at
       FROM debt_transactions ORDER BY created_at DESC`,
    )
    .all() as Array<Record<string, unknown>>;

  const debtTransactions: DebtTransaction[] = debtRows.map((r) => ({
    id: String(r.id),
    customerId: String(r.customer_id),
    type: String(r.type) as DebtTransaction['type'],
    amount: Number(r.amount),
    note: String(r.note),
    invoiceId: r.invoice_id ? String(r.invoice_id) : undefined,
    invoiceNumber: r.invoice_number ? String(r.invoice_number) : undefined,
    paymentMethod: r.payment_method
      ? (String(r.payment_method) as PaymentMethod)
      : undefined,
    createdAt: String(r.created_at),
  }));

  const itemRows = db
    .prepare(
      `SELECT invoice_id, product_id, name, sku, unit, qty, unit_price, cost_price, line_total
       FROM invoice_items ORDER BY id ASC`,
    )
    .all() as Array<Record<string, unknown>>;

  const itemsByInvoice = new Map<string, InvoiceItem[]>();
  for (const r of itemRows) {
    const invId = String(r.invoice_id);
    const list = itemsByInvoice.get(invId) ?? [];
    list.push({
      productId: String(r.product_id),
      name: String(r.name),
      sku: String(r.sku),
      unit: String(r.unit),
      qty: Number(r.qty),
      unitPrice: Number(r.unit_price),
      costPrice: Number(r.cost_price),
      lineTotal: Number(r.line_total),
    });
    itemsByInvoice.set(invId, list);
  }

  const invoiceRows = db
    .prepare(
      `SELECT id, invoice_number, customer_id, customer_name, subtotal, discount,
              tax_percent, tax_amount, total, amount_paid, amount_due,
              payment_mode, status, note, created_at
       FROM invoices ORDER BY created_at DESC`,
    )
    .all() as Array<Record<string, unknown>>;

  const invoices: Invoice[] = invoiceRows.map((r) => {
    const id = String(r.id);
    return {
      id,
      invoiceNumber: String(r.invoice_number),
      customerId: r.customer_id ? String(r.customer_id) : undefined,
      customerName: String(r.customer_name),
      items: itemsByInvoice.get(id) ?? [],
      subtotal: Number(r.subtotal),
      discount: Number(r.discount),
      taxPercent: Number(r.tax_percent),
      taxAmount: Number(r.tax_amount),
      total: Number(r.total),
      amountPaid: Number(r.amount_paid),
      amountDue: Number(r.amount_due),
      paymentMode: String(r.payment_mode) as Invoice['paymentMode'],
      status: String(r.status) as Invoice['status'],
      note: String(r.note),
      createdAt: String(r.created_at),
    };
  });

  return {
    version: STORE_VERSION,
    settings,
    products,
    customers,
    debtTransactions,
    invoices,
  };
}

export function upsertProductInDb(
  db: DatabaseSync,
  input: Omit<Product, 'id' | 'updatedAt'> & { id?: string },
): Product {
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

  db.prepare(
    `INSERT INTO products (id, name, sku, category, unit, cost_price, selling_price, stock, low_stock_threshold, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       sku = excluded.sku,
       category = excluded.category,
       unit = excluded.unit,
       cost_price = excluded.cost_price,
       selling_price = excluded.selling_price,
       stock = excluded.stock,
       low_stock_threshold = excluded.low_stock_threshold,
       updated_at = excluded.updated_at`,
  ).run(
    clean.id,
    clean.name,
    clean.sku,
    clean.category,
    clean.unit,
    clean.costPrice,
    clean.sellingPrice,
    clean.stock,
    clean.lowStockThreshold,
    clean.updatedAt,
  );

  return clean;
}

export function adjustProductStockInDb(
  db: DatabaseSync,
  productId: string,
  delta: number,
): void {
  const row = db
    .prepare('SELECT stock FROM products WHERE id = ?')
    .get(productId) as { stock: number } | undefined;
  if (!row) {
    throw new Error('Product not found.');
  }
  const nextStock = roundMoney(Number(row.stock) + delta);
  db.prepare('UPDATE products SET stock = ?, updated_at = ? WHERE id = ?').run(
    nextStock,
    new Date().toISOString(),
    productId,
  );
}

export function deleteProductInDb(db: DatabaseSync, productId: string): void {
  db.prepare('DELETE FROM products WHERE id = ?').run(productId);
}

export function upsertCustomerInDb(
  db: DatabaseSync,
  input: Omit<Customer, 'id' | 'createdAt'> & { id?: string },
): Customer {
  if (!input.name || !input.name.trim()) {
    throw new Error('Customer name is required.');
  }
  const existing = input.id
    ? (db
        .prepare('SELECT created_at FROM customers WHERE id = ?')
        .get(input.id) as { created_at: string } | undefined)
    : undefined;

  const clean: Customer = {
    id: input.id || generateId('cust'),
    name: input.name.trim(),
    phone: (input.phone ?? '').trim(),
    address: (input.address ?? '').trim(),
    notes: (input.notes ?? '').trim(),
    creditLimit: Math.max(0, roundMoney(Number(input.creditLimit) || 0)),
    createdAt: existing?.created_at ?? new Date().toISOString(),
  };

  db.prepare(
    `INSERT INTO customers (id, name, phone, address, notes, credit_limit, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       phone = excluded.phone,
       address = excluded.address,
       notes = excluded.notes,
       credit_limit = excluded.credit_limit`,
  ).run(
    clean.id,
    clean.name,
    clean.phone,
    clean.address,
    clean.notes,
    clean.creditLimit,
    clean.createdAt,
  );

  return clean;
}

export function deleteCustomerInDb(db: DatabaseSync, customerId: string): void {
  db.prepare('DELETE FROM customers WHERE id = ?').run(customerId);
}

export function recordDebtEntryInDb(
  db: DatabaseSync,
  params: {
    customerId: string;
    type: 'payment' | 'adjustment_add' | 'adjustment_sub';
    amount: number;
    paymentMethod?: PaymentMethod;
    note: string;
  },
): DebtTransaction {
  const customer = db
    .prepare('SELECT id FROM customers WHERE id = ?')
    .get(params.customerId);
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

  db.prepare(
    `INSERT INTO debt_transactions (id, customer_id, type, amount, note, invoice_id, invoice_number, payment_method, created_at)
     VALUES (?, ?, ?, ?, ?, NULL, NULL, ?, ?)`,
  ).run(
    tx.id,
    tx.customerId,
    tx.type,
    tx.amount,
    tx.note,
    tx.paymentMethod ?? null,
    tx.createdAt,
  );

  return tx;
}

export function createBillInDb(
  db: DatabaseSync,
  input: CheckoutInput,
): Invoice {
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new Error('Add at least one item to generate a bill.');
  }

  return runInTransaction(db, () => {
    const settings = getSettingsFromDb(db);
    const selectProduct = db.prepare(
      'SELECT id, name, sku, unit, cost_price, selling_price, stock FROM products WHERE id = ?',
    );

    const invoiceItems: InvoiceItem[] = [];
    for (const line of input.items) {
      const pRow = selectProduct.get(line.productId) as
        | Record<string, unknown>
        | undefined;
      if (!pRow) {
        throw new Error('Selected product was not found in inventory.');
      }
      if (!Number.isFinite(line.qty) || line.qty <= 0) {
        throw new Error(`Invalid quantity for ${String(pRow.name)}.`);
      }

      const unitPrice =
        line.unitPrice !== undefined && Number.isFinite(line.unitPrice)
          ? Math.max(0, roundMoney(line.unitPrice))
          : Number(pRow.selling_price);

      invoiceItems.push({
        productId: String(pRow.id),
        name: String(pRow.name),
        sku: String(pRow.sku),
        unit: String(pRow.unit),
        qty: roundMoney(line.qty),
        unitPrice,
        costPrice: Number(pRow.cost_price),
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
      const cust = db
        .prepare('SELECT id, name FROM customers WHERE id = ?')
        .get(input.customerId) as { id: string; name: string } | undefined;
      if (!cust) {
        throw new Error('Selected customer not found.');
      }
      customerName = cust.name;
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

    db.prepare(
      `INSERT INTO invoices (id, invoice_number, customer_id, customer_name, subtotal, discount, tax_percent, tax_amount, total, amount_paid, amount_due, payment_mode, status, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      invoice.id,
      invoice.invoiceNumber,
      invoice.customerId ?? null,
      invoice.customerName,
      invoice.subtotal,
      invoice.discount,
      invoice.taxPercent,
      invoice.taxAmount,
      invoice.total,
      invoice.amountPaid,
      invoice.amountDue,
      invoice.paymentMode,
      invoice.status,
      invoice.note,
      invoice.createdAt,
    );

    const insertItem = db.prepare(
      `INSERT INTO invoice_items (invoice_id, product_id, name, sku, unit, qty, unit_price, cost_price, line_total)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const updateStock = db.prepare(
      'UPDATE products SET stock = ROUND(stock - ?, 2), updated_at = ? WHERE id = ?',
    );

    for (const item of invoiceItems) {
      insertItem.run(
        invoice.id,
        item.productId,
        item.name,
        item.sku,
        item.unit,
        item.qty,
        item.unitPrice,
        item.costPrice,
        item.lineTotal,
      );
      updateStock.run(item.qty, now, item.productId);
    }

    if (totals.amountDue > 0 && input.customerId) {
      db.prepare(
        `INSERT INTO debt_transactions (id, customer_id, type, amount, note, invoice_id, invoice_number, payment_method, created_at)
         VALUES (?, ?, 'credit_sale', ?, ?, ?, ?, NULL, ?)`,
      ).run(
        generateId('tx'),
        input.customerId,
        totals.amountDue,
        `Due from ${invoiceNumber}`,
        invoice.id,
        invoiceNumber,
        now,
      );
    }

    db.prepare(
      'UPDATE settings SET next_invoice_number = next_invoice_number + 1 WHERE id = 1',
    ).run();

    return invoice;
  });
}

export function updateSettingsInDb(
  db: DatabaseSync,
  partial: Partial<ShopSettings>,
): ShopSettings {
  const current = getSettingsFromDb(db);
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
        Number(partial.nextInvoiceNumber ?? current.nextInvoiceNumber) || 1001,
      ),
    ),
  };

  db.prepare(
    `INSERT INTO settings (id, shop_name, shop_phone, shop_address, currency_symbol, default_tax_percent, tax_label, receipt_footer, next_invoice_number)
     VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       shop_name = excluded.shop_name,
       shop_phone = excluded.shop_phone,
       shop_address = excluded.shop_address,
       currency_symbol = excluded.currency_symbol,
       default_tax_percent = excluded.default_tax_percent,
       tax_label = excluded.tax_label,
       receipt_footer = excluded.receipt_footer,
       next_invoice_number = excluded.next_invoice_number`,
  ).run(
    next.shopName,
    next.shopPhone,
    next.shopAddress,
    next.currencySymbol,
    next.defaultTaxPercent,
    next.taxLabel,
    next.receiptFooter,
    next.nextInvoiceNumber,
  );

  return next;
}

export function importBackupIntoDb(
  db: DatabaseSync,
  backup: ShopState,
): void {
  runInTransaction(db, () => {
    db.exec(`
      DELETE FROM debt_transactions;
      DELETE FROM invoice_items;
      DELETE FROM invoices;
      DELETE FROM customers;
      DELETE FROM products;
    `);

    updateSettingsInDb(db, backup.settings);

    const insProd = db.prepare(
      `INSERT INTO products (id, name, sku, category, unit, cost_price, selling_price, stock, low_stock_threshold, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const p of backup.products) {
      insProd.run(
        p.id,
        p.name,
        p.sku ?? '',
        p.category ?? 'General',
        p.unit ?? 'pcs',
        Number(p.costPrice) || 0,
        Number(p.sellingPrice) || 0,
        Number(p.stock) || 0,
        Number(p.lowStockThreshold) || 0,
        p.updatedAt ?? new Date().toISOString(),
      );
    }

    const insCust = db.prepare(
      `INSERT INTO customers (id, name, phone, address, notes, credit_limit, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const c of backup.customers) {
      insCust.run(
        c.id,
        c.name,
        c.phone ?? '',
        c.address ?? '',
        c.notes ?? '',
        Number(c.creditLimit) || 0,
        c.createdAt ?? new Date().toISOString(),
      );
    }

    const insInv = db.prepare(
      `INSERT INTO invoices (id, invoice_number, customer_id, customer_name, subtotal, discount, tax_percent, tax_amount, total, amount_paid, amount_due, payment_mode, status, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const insItem = db.prepare(
      `INSERT INTO invoice_items (invoice_id, product_id, name, sku, unit, qty, unit_price, cost_price, line_total)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    const validCustomerIds = new Set(backup.customers.map((c) => c.id));
    const validInvoiceIds = new Set(backup.invoices.map((i) => i.id));

    for (const inv of backup.invoices) {
      const custId =
        inv.customerId && validCustomerIds.has(inv.customerId)
          ? inv.customerId
          : null;
      insInv.run(
        inv.id,
        inv.invoiceNumber,
        custId,
        inv.customerName,
        Number(inv.subtotal) || 0,
        Number(inv.discount) || 0,
        Number(inv.taxPercent) || 0,
        Number(inv.taxAmount) || 0,
        Number(inv.total) || 0,
        Number(inv.amountPaid) || 0,
        Number(inv.amountDue) || 0,
        inv.paymentMode ?? 'Cash',
        inv.status ?? 'paid',
        inv.note ?? '',
        inv.createdAt ?? new Date().toISOString(),
      );
      for (const item of inv.items ?? []) {
        insItem.run(
          inv.id,
          item.productId,
          item.name,
          item.sku ?? '',
          item.unit ?? 'pcs',
          Number(item.qty) || 0,
          Number(item.unitPrice) || 0,
          Number(item.costPrice) || 0,
          Number(item.lineTotal) || 0,
        );
      }
    }

    const insDebt = db.prepare(
      `INSERT INTO debt_transactions (id, customer_id, type, amount, note, invoice_id, invoice_number, payment_method, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const tx of backup.debtTransactions) {
      if (!validCustomerIds.has(tx.customerId)) continue;
      const invId =
        tx.invoiceId && validInvoiceIds.has(tx.invoiceId) ? tx.invoiceId : null;
      insDebt.run(
        tx.id,
        tx.customerId,
        tx.type,
        Number(tx.amount),
        tx.note ?? '',
        invId,
        tx.invoiceNumber ?? null,
        tx.paymentMethod ?? null,
        tx.createdAt ?? new Date().toISOString(),
      );
    }
  });
}
