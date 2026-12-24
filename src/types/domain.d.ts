export type Identifier = string;

export type UserRole = "buyer" | "seller" | "admin";
export type SellerApprovalStatus = "not-applicable" | "pending" | "approved" | "rejected";
export type ProductModerationStatus = "draft" | "pending" | "approved" | "rejected";
export type OrderStatus =
  | "placed"
  | "confirmed"
  | "processing"
  | "shipped"
  | "delivered"
  | "cancelled"
  | (string & {});
export type PaymentMethod = "cash-on-delivery" | "card";
export type PaymentStatus = "pending" | "paid" | "failed" | "refunded";

export interface CategoryRef {
  _id: Identifier;
  name?: string;
  categoryName?: string;
}

export interface SellerProfile {
  shopId?: string;
  slug?: string;
  shopName?: string;
  bio?: string;
  city?: string;
  district?: string;
  logo?: string;
  bannerImage?: string;
  country?: string;
  contactEmail?: string;
  contactPhone?: string;
  website?: string;
  facebook?: string;
  instagram?: string;
  craftCategories?: Array<Identifier | CategoryRef>;
}

export interface User {
  _id?: Identifier;
  id?: Identifier;
  name?: string;
  email?: string;
  phone?: string;
  role?: UserRole;
  isActive?: boolean;
  sellerApprovalStatus?: SellerApprovalStatus;
  sellerProfile?: SellerProfile;
}

export interface ProductImage {
  url: string;
}

export interface Product {
  _id: Identifier;
  productId?: string;
  name: string;
  title?: string;
  description?: string;
  price: number;
  stock?: number;
  category?: Identifier | CategoryRef;
  seller?: Identifier | User;
  images?: string[];
  image?: string | ProductImage;
  materials?: string[];
  status?: ProductModerationStatus;
  rejectionReason?: string;
  isActive?: boolean;
  customizationAvailable?: boolean;
  averageRating?: number;
  reviewCount?: number;
  createdAt?: string;
}

export interface CartItem {
  productId: Identifier;
  name: string;
  price: number;
  quantity: number;
  stock?: number;
  image?: string;
  unavailable?: boolean;
}

export interface CartApiItem {
  product: Product;
  quantity: number;
  subtotal?: number;
}

export interface CartApiResponse {
  success: boolean;
  cart: {
    items: CartApiItem[];
    totalItems?: number;
    totalAmount?: number;
  };
}

export interface WishlistApiResponse {
  success: boolean;
  wishlist: {
    products: Product[];
  };
}

export interface ShippingAddress {
  fullName: string;
  phone: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  district: string;
  postalCode: string;
  country?: string;
}

export interface OrderItem {
  product?: Identifier | Product;
  productId?: string;
  name: string;
  image?: string;
  price: number;
  quantity: number;
  subtotal?: number;
}

export interface Order {
  _id: Identifier;
  orderId: string;
  buyer?: Identifier | User;
  seller?: Identifier | User;
  items: OrderItem[];
  shippingAddress: ShippingAddress;
  subtotal?: number;
  deliveryFee?: number;
  totalAmount?: number;
  paymentMethod?: PaymentMethod;
  paymentStatus?: PaymentStatus;
  orderStatus: OrderStatus;
  cancellationReason?: string;
  createdAt?: string;
  updatedAt?: string;
  deliveredAt?: string | null;
  canCancel?: boolean;
}

export interface OrderHistoryPage {
  orders: Order[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface Review {
  _id: Identifier;
  reviewId: string;
  product: Identifier | Product;
  buyer: Identifier | User;
  order: Identifier | Order;
  rating: number;
  comment: string;
  isVisible: boolean;
  createdAt?: string;
  updatedAt?: string;
}

/** Error responses use { success: false, message }, with optional fields by route. */
export interface ApiErrorResponse {
  success: false;
  message: string;
  errors?: Record<string, string>;
}

export interface ApiEnvelope<T> {
  success: boolean;
  data?: T;
  message?: string;
}
