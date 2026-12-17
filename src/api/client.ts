import type {
  Customer,
  DebtTransaction,
  Invoice,
  PaymentMethod,
  Product,
  ShopSettings,
  ShopState,
} from '../types/shop';
import type { CheckoutInput } from '../store/shopLogic';

export interface AuthUser {
  id: string;
  username: string;
  role: string;
  hasRecoveryCode?: boolean;
  whatsappNumber?: string;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      res.status,
      (data as { error?: string }).error || `Request failed (${res.status})`,
    );
  }
  return data as T;
}

export const api = {
  authStatus: () =>
    request<{
      needsSetup: boolean;
      user: AuthUser | null;
      database?: string;
      storageLabel?: string;
      whatsappConfigured?: boolean;
    }>('/api/auth/status'),

  setupOwner: (username: string, password: string, whatsappNumber = '') =>
    request<{ user: AuthUser; recoveryCode: string }>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify({ username, password, whatsappNumber }),
    }),

  login: (username: string, password: string) =>
    request<{ user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),

  sendForgotPinOtp: (username: string) =>
    request<{ maskedPhone: string }>('/api/auth/forgot-pin/send-otp', {
      method: 'POST',
      body: JSON.stringify({ username }),
    }),

  verifyForgotPinOtp: (username: string, otp: string, newPassword: string) =>
    request<{ user: AuthUser }>('/api/auth/forgot-pin/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ username, otp, newPassword }),
    }),

  updateWhatsAppNumber: (whatsappNumber: string) =>
    request<{ whatsappNumber: string }>('/api/auth/whatsapp', {
      method: 'PUT',
      body: JSON.stringify({ whatsappNumber }),
    }),

  forgotPassword: (
    username: string,
    recoveryCode: string,
    newPassword: string,
  ) =>
    request<{ user: AuthUser; newRecoveryCode: string }>(
      '/api/auth/forgot-password',
      {
        method: 'POST',
        body: JSON.stringify({ username, recoveryCode, newPassword }),
      },
    ),

  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ ok: boolean }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  regenerateRecoveryCode: () =>
    request<{ recoveryCode: string }>('/api/auth/recovery-code', {
      method: 'POST',
    }),

  logout: () =>
    request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  getState: () => request<{ state: ShopState }>('/api/state'),

  createBill: (input: CheckoutInput) =>
    request<{ invoice: Invoice; state: ShopState }>('/api/bills', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  upsertProduct: (
    product: Omit<Product, 'id' | 'updatedAt'> & { id?: string },
  ) =>
    request<{ product: Product; state: ShopState }>('/api/products', {
      method: 'POST',
      body: JSON.stringify(product),
    }),

  adjustStock: (productId: string, delta: number) =>
    request<{ state: ShopState }>(
      `/api/products/${encodeURIComponent(productId)}/stock`,
      {
        method: 'POST',
        body: JSON.stringify({ delta }),
      },
    ),

  deleteProduct: (productId: string) =>
    request<{ state: ShopState }>(
      `/api/products/${encodeURIComponent(productId)}`,
      { method: 'DELETE' },
    ),

  upsertCustomer: (
    customer: Omit<Customer, 'id' | 'createdAt'> & { id?: string },
  ) =>
    request<{ customer: Customer; state: ShopState }>('/api/customers', {
      method: 'POST',
      body: JSON.stringify(customer),
    }),

  deleteCustomer: (customerId: string) =>
    request<{ state: ShopState }>(
      `/api/customers/${encodeURIComponent(customerId)}`,
      { method: 'DELETE' },
    ),

  addDebtEntry: (params: {
    customerId: string;
    type: 'payment' | 'adjustment_add' | 'adjustment_sub';
    amount: number;
    paymentMethod?: PaymentMethod;
    note: string;
  }) =>
    request<{ transaction: DebtTransaction; state: ShopState }>('/api/debt', {
      method: 'POST',
      body: JSON.stringify(params),
    }),

  updateSettings: (partial: Partial<ShopSettings>) =>
    request<{ state: ShopState }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(partial),
    }),

  importBackup: (rawJson: string) =>
    request<{ state: ShopState }>('/api/backup/import', {
      method: 'POST',
      body: JSON.stringify({ rawJson }),
    }),

  loadDemo: () =>
    request<{ state: ShopState }>('/api/backup/demo', { method: 'POST' }),

  resetEmpty: () =>
    request<{ state: ShopState }>('/api/backup/reset', { method: 'POST' }),
};
