import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import type {
  Customer,
  Invoice,
  PaymentMethod,
  Product,
  ShopSettings,
  ShopState,
} from '../types/shop';
import type { CheckoutInput } from './shopLogic';
import { createEmptyState } from './shopLogic';
import { ApiError, api } from '../api/client';
import type { AuthUser } from '../api/client';

type AuthStatus = 'loading' | 'setup' | 'login' | 'authenticated' | 'error';

interface ShopContextValue {
  state: ShopState;
  authStatus: AuthStatus;
  authUser: AuthUser | null;
  storageLabel: string;
  pendingRecoveryCode: string | null;
  dismissRecoveryCode: () => void;
  connectionError: string | null;
  retryConnection: () => Promise<void>;
  setupOwner: (
    username: string,
    password: string,
    securityQuestion?: string,
    securityAnswer?: string,
  ) => Promise<void>;
  login: (username: string, password: string) => Promise<void>;
  fetchSecurityQuestion: (username: string) => Promise<string>;
  resetPinWithSecurityQuestion: (
    username: string,
    securityAnswer: string,
    newPassword: string,
  ) => Promise<void>;
  updateSecurityQuestion: (
    securityQuestion: string,
    securityAnswer: string,
  ) => Promise<void>;
  resetPinWithRecovery: (
    username: string,
    recoveryCode: string,
    newPassword: string,
  ) => Promise<void>;
  changePassword: (
    currentPassword: string,
    newPassword: string,
  ) => Promise<void>;
  regenerateRecoveryCode: () => Promise<string>;
  logout: () => Promise<void>;
  createBill: (input: CheckoutInput) => Promise<Invoice>;
  addOrUpdateProduct: (
    product: Omit<Product, 'id' | 'updatedAt'> & { id?: string },
  ) => Promise<Product>;
  adjustProductStock: (productId: string, delta: number) => Promise<void>;
  deleteProduct: (productId: string) => Promise<void>;
  addOrUpdateCustomer: (
    customer: Omit<Customer, 'id' | 'createdAt'> & { id?: string },
  ) => Promise<Customer>;
  deleteCustomer: (customerId: string) => Promise<void>;
  addDebtEntry: (params: {
    customerId: string;
    type: 'payment' | 'adjustment_add' | 'adjustment_sub';
    amount: number;
    paymentMethod?: PaymentMethod;
    note: string;
  }) => Promise<void>;
  updateSettings: (partial: Partial<ShopSettings>) => Promise<void>;
  importBackup: (rawJson: string) => Promise<void>;
  resetToEmpty: () => Promise<void>;
  loadDemoData: () => Promise<void>;
}

const ShopContext = createContext<ShopContextValue | null>(null);

export function ShopProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<ShopState>(() => createEmptyState());
  const [authStatus, setAuthStatus] = useState<AuthStatus>('loading');
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [storageLabel, setStorageLabel] = useState<string>('Database');
  const [pendingRecoveryCode, setPendingRecoveryCode] = useState<string | null>(
    null,
  );
  const [connectionError, setConnectionError] = useState<string | null>(null);

  const bootstrap = useCallback(async () => {
    setAuthStatus('loading');
    setConnectionError(null);
    try {
      const status = await api.authStatus();
      if (status.storageLabel) {
        setStorageLabel(status.storageLabel);
      }
      if (status.needsSetup) {
        setAuthUser(null);
        setAuthStatus('setup');
        return;
      }
      if (!status.user) {
        setAuthUser(null);
        setAuthStatus('login');
        return;
      }
      setAuthUser(status.user);
      const { state: serverState } = await api.getState();
      setState(serverState);
      setAuthStatus('authenticated');
    } catch (err) {
      setConnectionError(
        err instanceof Error
          ? err.message
          : 'Could not reach the ShopLedger SQLite server.',
      );
      setAuthStatus('error');
    }
  }, []);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  const handleApiError = (err: unknown): never => {
    if (err instanceof ApiError && err.status === 401) {
      setAuthUser(null);
      setAuthStatus('login');
    }
    throw err;
  };

  const setupOwner = async (
    username: string,
    password: string,
    securityQuestion = '',
    securityAnswer = '',
  ) => {
    const { user, recoveryCode } = await api.setupOwner(
      username,
      password,
      securityQuestion,
      securityAnswer,
    );
    setAuthUser(user);
    setPendingRecoveryCode(recoveryCode);
    const { state: serverState } = await api.getState();
    setState(serverState);
    setAuthStatus('authenticated');
  };

  const login = async (username: string, password: string) => {
    const { user } = await api.login(username, password);
    setAuthUser(user);
    const { state: serverState } = await api.getState();
    setState(serverState);
    setAuthStatus('authenticated');
  };

  const fetchSecurityQuestion = async (username: string): Promise<string> => {
    const { securityQuestion } = await api.getSecurityQuestion(username);
    return securityQuestion;
  };

  const resetPinWithSecurityQuestion = async (
    username: string,
    securityAnswer: string,
    newPassword: string,
  ) => {
    const { user } = await api.verifySecurityQuestionReset(
      username,
      securityAnswer,
      newPassword,
    );
    setAuthUser(user);
    const { state: serverState } = await api.getState();
    setState(serverState);
    setAuthStatus('authenticated');
  };

  const updateSecurityQuestion = async (
    securityQuestion: string,
    securityAnswer: string,
  ) => {
    try {
      const { securityQuestion: saved } = await api.updateSecurityQuestion(
        securityQuestion,
        securityAnswer,
      );
      setAuthUser((prev) =>
        prev ? { ...prev, securityQuestion: saved } : prev,
      );
    } catch (err) {
      handleApiError(err);
    }
  };

  const resetPinWithRecovery = async (
    username: string,
    recoveryCode: string,
    newPassword: string,
  ) => {
    const { user, newRecoveryCode } = await api.forgotPassword(
      username,
      recoveryCode,
      newPassword,
    );
    setAuthUser(user);
    setPendingRecoveryCode(newRecoveryCode);
    const { state: serverState } = await api.getState();
    setState(serverState);
    setAuthStatus('authenticated');
  };

  const changePassword = async (
    currentPassword: string,
    newPassword: string,
  ) => {
    try {
      await api.changePassword(currentPassword, newPassword);
    } catch (err) {
      handleApiError(err);
    }
  };

  const regenerateRecoveryCode = async (): Promise<string> => {
    try {
      const { recoveryCode } = await api.regenerateRecoveryCode();
      setAuthUser((prev) =>
        prev ? { ...prev, hasRecoveryCode: true } : prev,
      );
      return recoveryCode;
    } catch (err) {
      return handleApiError(err);
    }
  };

  const logout = async () => {
    await api.logout();
    setAuthUser(null);
    setPendingRecoveryCode(null);
    setState(createEmptyState());
    setAuthStatus('login');
  };

  const createBill = async (input: CheckoutInput): Promise<Invoice> => {
    try {
      const res = await api.createBill(input);
      setState(res.state);
      return res.invoice;
    } catch (err) {
      return handleApiError(err);
    }
  };

  const addOrUpdateProduct = async (
    input: Omit<Product, 'id' | 'updatedAt'> & { id?: string },
  ): Promise<Product> => {
    try {
      const res = await api.upsertProduct(input);
      setState(res.state);
      return res.product;
    } catch (err) {
      return handleApiError(err);
    }
  };

  const adjustProductStock = async (productId: string, delta: number) => {
    try {
      const res = await api.adjustStock(productId, delta);
      setState(res.state);
    } catch (err) {
      handleApiError(err);
    }
  };

  const deleteProduct = async (productId: string) => {
    try {
      const res = await api.deleteProduct(productId);
      setState(res.state);
    } catch (err) {
      handleApiError(err);
    }
  };

  const addOrUpdateCustomer = async (
    input: Omit<Customer, 'id' | 'createdAt'> & { id?: string },
  ): Promise<Customer> => {
    try {
      const res = await api.upsertCustomer(input);
      setState(res.state);
      return res.customer;
    } catch (err) {
      return handleApiError(err);
    }
  };

  const deleteCustomer = async (customerId: string) => {
    try {
      const res = await api.deleteCustomer(customerId);
      setState(res.state);
    } catch (err) {
      handleApiError(err);
    }
  };

  const addDebtEntry = async (params: {
    customerId: string;
    type: 'payment' | 'adjustment_add' | 'adjustment_sub';
    amount: number;
    paymentMethod?: PaymentMethod;
    note: string;
  }) => {
    try {
      const res = await api.addDebtEntry(params);
      setState(res.state);
    } catch (err) {
      handleApiError(err);
    }
  };

  const updateSettings = async (partial: Partial<ShopSettings>) => {
    try {
      const res = await api.updateSettings(partial);
      setState(res.state);
    } catch (err) {
      handleApiError(err);
    }
  };

  const importBackup = async (rawJson: string) => {
    try {
      const res = await api.importBackup(rawJson);
      setState(res.state);
    } catch (err) {
      handleApiError(err);
    }
  };

  const resetToEmpty = async () => {
    try {
      const res = await api.resetEmpty();
      setState(res.state);
    } catch (err) {
      handleApiError(err);
    }
  };

  const loadDemoData = async () => {
    try {
      const res = await api.loadDemo();
      setState(res.state);
    } catch (err) {
      handleApiError(err);
    }
  };

  return (
    <ShopContext.Provider
      value={{
        state,
        authStatus,
        authUser,
        storageLabel,
        pendingRecoveryCode,
        dismissRecoveryCode: () => setPendingRecoveryCode(null),
        connectionError,
        retryConnection: bootstrap,
        setupOwner,
        login,
        fetchSecurityQuestion,
        resetPinWithSecurityQuestion,
        updateSecurityQuestion,
        resetPinWithRecovery,
        changePassword,
        regenerateRecoveryCode,
        logout,
        createBill,
        addOrUpdateProduct,
        adjustProductStock,
        deleteProduct,
        addOrUpdateCustomer,
        deleteCustomer,
        addDebtEntry,
        updateSettings,
        importBackup,
        resetToEmpty,
        loadDemoData,
      }}
    >
      {children}
    </ShopContext.Provider>
  );
}

export function useShop(): ShopContextValue {
  const ctx = useContext(ShopContext);
  if (!ctx) {
    throw new Error('useShop must be used inside ShopProvider');
  }
  return ctx;
}
