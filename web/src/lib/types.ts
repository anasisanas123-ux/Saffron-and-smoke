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

export type OrderType = "dine_in" | "takeaway" | "delivery";

export interface Order {
  id: string;
  order_number: number;
  table_id: string | null;
  // added by supabase/upgrade_v2.sql (undefined before it is run)
  order_type?: OrderType;
  customer_name?: string;
  customer_phone?: string;
  delivery_address?: string;
  delivery_fee?: number;
  confirmed_at?: string | null;
  preparing_at?: string | null;
  ready_at?: string | null;
  served_at?: string | null;
  served_by?: string | null;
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

export type CameraBrand = "hikvision" | "dahua" | "other" | "webcam" | "file";

export interface CameraZone {
  table_id: string;
  /** corner points, each [x, y] as a fraction (0..1) of the camera image */
  polygon: [number, number][];
}

export interface Camera {
  id: string;
  name: string;
  brand: CameraBrand;
  source: string;
  enabled: boolean;
  zones: CameraZone[];
  frame_width: number | null;
  frame_height: number | null;
  status: "unknown" | "online" | "offline";
  status_message: string;
  last_seen: string | null;
  snapshot_at: string | null;
  snapshot_requested_at: string | null;
  created_at: string;
}

export interface VisionSettings {
  free_after_seconds: number;
  occupied_min_frames: number;
  confidence: number;
  detect_leftovers: boolean;
  agent_last_seen: string | null;
  agent_info: string;
}

export type StaffRole = "admin" | "kitchen" | "waiter";

export interface TableRequest {
  id: string;
  table_id: string | null;
  order_id: string | null;
  kind: "waiter" | "bill" | "bad_review";
  message: string;
  status: "open" | "done";
  created_at: string;
  resolved_at: string | null;
  restaurant_tables?: Pick<RestaurantTable, "code" | "label"> | null;
}

export interface RestaurantSettings {
  takeaway_enabled: boolean;
  delivery_enabled: boolean;
  delivery_fee: number;
  delivery_min_order: number;
  late_after_minutes: number;
  notify_email: string;
  daily_summary_enabled: boolean;
  bad_review_threshold: number;
}

/** What the customer menu needs to know about off-table ordering. */
export interface OrderingOptions {
  takeaway: boolean;
  delivery: boolean;
  deliveryFee: number;
  deliveryMin: number;
}
