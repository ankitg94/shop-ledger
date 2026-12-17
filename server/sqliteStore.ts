import type { DatabaseSync } from 'node:sqlite';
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
import {
  authenticateUser,
  changeUserPassword,
  createSession,
  deleteSession,
  getSessionUser,
  hasAnyOwnerAccount,
  regenerateRecoveryCode,
  registerOwner,
  requestWhatsAppOtpInDb,
  resetPasswordWithRecovery,
  updateOwnerWhatsApp,
  verifyWhatsAppOtpInDb,
} from './auth.ts';
import type { WhatsAppSenderFn } from './whatsapp.ts';
import {
  adjustProductStockInDb,
  createBillInDb,
  deleteCustomerInDb,
  deleteProductInDb,
  getFullShopState,
  getSettingsFromDb,
  importBackupIntoDb,
  openDatabase,
  recordDebtEntryInDb,
  updateSettingsInDb,
  upsertCustomerInDb,
  upsertProductInDb,
} from './db.ts';
import type { ShopStore } from './store.ts';

export class SqliteShopStore implements ShopStore {
  readonly engineName = 'sqlite' as const;
  readonly storageLabel: string;
  private readonly db: DatabaseSync;

  constructor(dbPath?: string) {
    this.db = openDatabase(dbPath);
    this.storageLabel = dbPath === ':memory:' ? 'SQLite (:memory:)' : 'SQLite (data/shop.db)';
  }

  async hasAnyOwnerAccount(): Promise<boolean> {
    return hasAnyOwnerAccount(this.db);
  }

  async registerOwner(
    username: string,
    password: string,
    whatsappNumber = '',
  ): Promise<{ user: AuthUser; recoveryCode: string }> {
    return registerOwner(this.db, username, password, whatsappNumber);
  }

  async authenticateUser(
    username: string,
    password: string,
  ): Promise<AuthUser | null> {
    return authenticateUser(this.db, username, password);
  }

  async updateWhatsAppNumber(
    userId: string,
    whatsappNumber: string,
  ): Promise<string> {
    return updateOwnerWhatsApp(this.db, userId, whatsappNumber);
  }

  async requestWhatsAppOtp(
    username: string,
    sender: WhatsAppSenderFn,
  ): Promise<{ maskedPhone: string }> {
    const settings = getSettingsFromDb(this.db);
    return requestWhatsAppOtpInDb(
      this.db,
      username,
      sender,
      settings.shopName,
    );
  }

  async verifyWhatsAppOtpAndResetPin(
    username: string,
    otp: string,
    newPassword: string,
  ): Promise<AuthUser> {
    return verifyWhatsAppOtpInDb(this.db, username, otp, newPassword);
  }

  async regenerateRecoveryCode(userId: string): Promise<string> {
    return regenerateRecoveryCode(this.db, userId);
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    changeUserPassword(this.db, userId, currentPassword, newPassword);
  }

  async resetPasswordWithRecovery(
    username: string,
    recoveryOrMasterCode: string,
    newPassword: string,
  ): Promise<{ user: AuthUser; newRecoveryCode: string }> {
    return resetPasswordWithRecovery(
      this.db,
      username,
      recoveryOrMasterCode,
      newPassword,
    );
  }

  async createSession(userId: string): Promise<string> {
    return createSession(this.db, userId);
  }

  async getSessionUser(rawToken: string | undefined): Promise<AuthUser | null> {
    return getSessionUser(this.db, rawToken);
  }

  async deleteSession(rawToken: string | undefined): Promise<void> {
    deleteSession(this.db, rawToken);
  }

  async getFullShopState(): Promise<ShopState> {
    return getFullShopState(this.db);
  }

  async getSettings(): Promise<ShopSettings> {
    return getSettingsFromDb(this.db);
  }

  async upsertProduct(
    input: Omit<Product, 'id' | 'updatedAt'> & { id?: string },
  ): Promise<Product> {
    return upsertProductInDb(this.db, input);
  }

  async adjustProductStock(productId: string, delta: number): Promise<void> {
    adjustProductStockInDb(this.db, productId, delta);
  }

  async deleteProduct(productId: string): Promise<void> {
    deleteProductInDb(this.db, productId);
  }

  async upsertCustomer(
    input: Omit<Customer, 'id' | 'createdAt'> & { id?: string },
  ): Promise<Customer> {
    return upsertCustomerInDb(this.db, input);
  }

  async deleteCustomer(customerId: string): Promise<void> {
    deleteCustomerInDb(this.db, customerId);
  }

  async recordDebtEntry(params: {
    customerId: string;
    type: 'payment' | 'adjustment_add' | 'adjustment_sub';
    amount: number;
    paymentMethod?: PaymentMethod;
    note: string;
  }): Promise<DebtTransaction> {
    return recordDebtEntryInDb(this.db, params);
  }

  async createBill(input: CheckoutInput): Promise<Invoice> {
    return createBillInDb(this.db, input);
  }

  async updateSettings(
    partial: Partial<ShopSettings>,
  ): Promise<ShopSettings> {
    return updateSettingsInDb(this.db, partial);
  }

  async importBackup(backup: ShopState): Promise<void> {
    importBackupIntoDb(this.db, backup);
  }

  async close(): Promise<void> {
    this.db.close();
  }
}
