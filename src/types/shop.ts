export type PaymentMethod = 'Cash' | 'UPI' | 'Card' | 'Bank';
export type InvoicePaymentMode = 'Cash' | 'UPI' | 'Card' | 'Credit' | 'Split';
export type InvoiceStatus = 'paid' | 'partial' | 'unpaid';

export interface ShopSettings {
  shopName: string;
  shopPhone: string;
  shopAddress: string;
  currencySymbol: string;
  defaultTaxPercent: number;
  taxLabel: string;
  receiptFooter: string;
  nextInvoiceNumber: number;
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  category: string;
  subCategory?: string;
  unit: string;
  bundleUnit?: string;
  unitsPerBundle?: number;
  bundlePrice?: number;
  packUnit?: string;
  unitsPerPack?: number;
  costPrice: number;
  sellingPrice: number;
  wholesalePrice?: number;
  wholesalePackPrice?: number;
  stock: number;
  lowStockThreshold: number;
  mfdDate?: string;
  expiryDate?: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  address: string;
  notes: string;
  creditLimit: number;
  createdAt: string;
}

export type DebtTransactionType =
  | 'credit_sale'
  | 'payment'
  | 'adjustment_add'
  | 'adjustment_sub';

export interface DebtTransaction {
  id: string;
  customerId: string;
  type: DebtTransactionType;
  amount: number;
  note: string;
  invoiceId?: string;
  invoiceNumber?: string;
  paymentMethod?: PaymentMethod;
  createdAt: string;
}

export interface InvoiceItem {
  productId: string;
  name: string;
  sku: string;
  unit: string;
  qty: number;
  stockQty?: number;
  unitPrice: number;
  costPrice: number;
  lineTotal: number;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  customerId?: string;
  customerName: string;
  items: InvoiceItem[];
  subtotal: number;
  discount: number;
  taxPercent: number;
  taxAmount: number;
  total: number;
  amountPaid: number;
  amountDue: number;
  paymentMode: InvoicePaymentMode;
  status: InvoiceStatus;
  note: string;
  createdAt: string;
}

export type MoneyRecordType = 'asset' | 'liability';

export interface MoneyRecord {
  id: string;
  type: MoneyRecordType;
  title: string;
  category: string;
  amount: number;
  date: string;
  notes: string;
  updatedAt: string;
}

export interface ShopState {
  version: number;
  settings: ShopSettings;
  products: Product[];
  customers: Customer[];
  debtTransactions: DebtTransaction[];
  invoices: Invoice[];
  moneyRecords: MoneyRecord[];
}
