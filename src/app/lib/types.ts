'use client';
import type { Timestamp } from 'firebase/firestore';

export type TransactionType = 'income' | 'expense';
export type PaymentMethod = 'pix' | 'dinheiro' | 'cartao' | 'fiado' | 'permuta';
export type TransactionStatus = 'pending' | 'preparing' | 'ready' | 'paid' | 'cancelled';

export interface SelectedOptional extends Optional {
  quantity: number;
}

export interface CartItem {
  id: string;
  name: string;
  price: number;
  quantity: number;
  cost?: number;
  categoryId?: string;
  hasOptionals?: boolean;
  allowedOptionals?: string[];
  selectedOptionals?: SelectedOptional[];
}

export interface Transaction {
  id: string;
  userId: string;
  type: TransactionType;
  description: string;
  category: string;
  amount: number;
  discount?: number;
  deliveryFee?: number;
  additionalDescription?: string;
  additionalValue?: number;
  selectedOptionals?: SelectedOptional[];
  cartItems?: CartItem[];
  downPayment?: number;
  paymentMethod?: PaymentMethod | null;
  status: TransactionStatus;
  customerId?: string;
  timestamp: Timestamp;
  dateMs: number;
  receiptUrl?: string;
  fromStorefront?: boolean;
  scheduledAt?: Timestamp;
  deliveryType?: 'delivery' | 'pickup';
  orderNumber?: number;
  isDelivered?: boolean;
  customerInfo?: Partial<Customer>;
  isInstallment?: boolean;
  installmentIndex?: number;
  totalInstallments?: number;
  purchaseGroupId?: string;
  creditCard?: string;
  changeFor?: number;
}

export interface ProductSize {
  name: string;
  price: number;
  cost?: number;
}

export interface Product {
  id: string;
  name: string;
  price: number;
  cost?: number;
  promotionalPrice?: number;
  categoryId?: string;
  imageUrl?: string;
  isFeatured?: boolean;
  isPromotion?: boolean;
  isAvailable?: boolean;
  salesCount?: number;
  sizes?: ProductSize[];
  hasOptionals?: boolean;
  allowedOptionals?: string[];
  hasMinOrder?: boolean;
  minOrderQuantity?: number | null;
}

export interface Customer {
  id: string;
  name: string;
  whatsapp?: string;
  cep?: string;
  street?: string;
  number?: string;
  complement?: string;
  neighborhood?: string;
  city?: string;
  state?: string;
}

export interface Employee {
  id: string;
  name: string;
  role?: string;
  phone?: string;
}

export interface ProductCategory {
  id: string;
  name: string;
}

export interface Optional {
  id: string;
  name: string;
  price: number;
}

export type DayOfWeek = 'sunday' | 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday';

export interface OpeningHours {
  enabled: boolean;
  open: string;
  close: string;
}

export interface AppSettings {
  storeName?: string;
  pixKey?: string;
  address?: string;
  phone?: string;
  coverImageUrl?: string;
  logoUrl?: string;
  openingHours?: Record<DayOfWeek, OpeningHours>;
}

