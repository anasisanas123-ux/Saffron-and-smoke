export type MediaType = "image" | "spin" | "model";

export interface Category {
  id: string;
  name: string;
  sort_order: number;
}

export interface MenuItem {
  id: string;
  category_id: string | null;
  name: string;
  description: string;
  price: number;
  image_url: string | null;
  media_type: MediaType;
  spin_frames: string[];
  model_url: string | null;
  model_ios_url: string | null;
  is_available: boolean;
  is_veg: boolean;
  spicy_level: number;
  sort_order: number;
}

export type TableStatus = "free" | "occupied" | "needs_cleaning" | "reserved";

export interface RestaurantTable {
  id: string;
  code: string;
  label: string;
  seats: number;
  qr_token: string;
  status: TableStatus;
  people_count: number;
  status_source: "manual" | "camera";
  status_updated_at: string;
  camera_last_seen: string | null;
  pos_x: number;
  pos_y: number;
  shape: "square" | "round" | "long";
}

export type OrderStatus = "pending" | "confirmed" | "preparing" | "ready" | "served" | "cancelled";

export interface OrderItem {
  id: string;
  order_id: string;
  menu_item_id: string | null;
  name: string;
  unit_price: number;
  quantity: number;
  note: string;
}

export interface Order {
  id: string;
  order_number: number;
  table_id: string | null;
  status: OrderStatus;
  payment_method: "online" | "cash";
  payment_status: "unpaid" | "paid" | "failed" | "refunded";
  subtotal: number;
  total: number;
  customer_note: string;
  created_at: string;
  updated_at: string;
  paid_at: string | null;
  order_items?: OrderItem[];
  restaurant_tables?: Pick<RestaurantTable, "code" | "label"> | null;
}
