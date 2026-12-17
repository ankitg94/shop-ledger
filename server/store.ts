import type {
  Customer,
  DebtTransaction,
  Invoice,
  PaymentMethod,
  Product,
  ShopSettings,
  ShopState,
} from '../src/types/shop.ts';
import type { CheckoutInput } from '../src/store/shopLogic.ts';
import type { AuthUser } from './auth.ts';

export interface ShopStore {
  readonly engineName: 'mongodb' | 'sqlite';
  readonly storageLabel: string;

  // Auth & sessions
  hasAnyOwnerAccount(): Promise<boolean>;
  registerOwner(
    username: string,
    password: string,
    securityQuestion?: string,
    securityAnswer?: string,
  ): Promise<{ user: AuthUser; recoveryCode: string }>;
  authenticateUser(
    username: string,
    password: string,
  ): Promise<AuthUser | null>;
  updateSecurityQuestion(
    userId: string,
    securityQuestion: string,
    securityAnswer: string,
  ): Promise<string>;
  getSecurityQuestion(username: string): Promise<string>;
  resetPinWithSecurityAnswer(
    username: string,
    securityAnswer: string,
    newPassword: string,
  ): Promise<AuthUser>;
  regenerateRecoveryCode(userId: string): Promise<string>;
  changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<void>;
  resetPasswordWithRecovery(
    username: string,
    recoveryOrMasterCode: string,
    newPassword: string,
  ): Promise<{ user: AuthUser; newRecoveryCode: string }>;
  createSession(userId: string): Promise<string>;
  getSessionUser(rawToken: string | undefined): Promise<AuthUser | null>;
  deleteSession(rawToken: string | undefined): Promise<void>;

  // Shop operations
  getFullShopState(): Promise<ShopState>;
  getSettings(): Promise<ShopSettings>;
  upsertProduct(
    input: Omit<Product, 'id' | 'updatedAt'> & { id?: string },
  ): Promise<Product>;
  adjustProductStock(productId: string, delta: number): Promise<void>;
  deleteProduct(productId: string): Promise<void>;
  upsertCustomer(
    input: Omit<Customer, 'id' | 'createdAt'> & { id?: string },
  ): Promise<Customer>;
  deleteCustomer(customerId: string): Promise<void>;
  recordDebtEntry(params: {
    customerId: string;
    type: 'payment' | 'adjustment_add' | 'adjustment_sub';
    amount: number;
    paymentMethod?: PaymentMethod;
    note: string;
  }): Promise<DebtTransaction>;
  createBill(input: CheckoutInput): Promise<Invoice>;
  updateSettings(partial: Partial<ShopSettings>): Promise<ShopSettings>;
  importBackup(backup: ShopState): Promise<void>;
  close(): Promise<void>;
}
