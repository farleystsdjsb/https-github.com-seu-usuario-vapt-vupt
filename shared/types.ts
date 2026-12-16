// Tipos compartilhados entre servidor e web (Vapt-Vupt)

export type Role = "passenger" | "driver" | "admin";

export type RideStatus =
  | "searching" // buscando motorista
  | "search_expired" // ninguém aceitou / sem motoristas
  | "accepted" // motorista a caminho do embarque
  | "driver_arrived" // motorista chegou ao embarque
  | "code_validated" // código validado, pronto para iniciar
  | "in_progress" // em viagem
  | "completed"
  | "cancelled";

export type PaymentMethod = "pix" | "card" | "cash";
export type PaymentStatus =
  | "pending"
  | "paid"
  | "failed"
  | "refunded"
  | "received_cash";

export type DocumentKind = "cnh" | "crlv" | "selfie" | "vehicle_doc";
export type DocumentStatus = "pending" | "approved" | "rejected";

export interface User {
  id: number;
  phone: string;
  name: string;
  username: string | null;
  email: string | null;
  photo: string | null;
  role: Role;
  rating: number;
  rating_count: number;
  rides_count: number;
  praise_count: number;
  platform_since: string;
  online: number; // 0/1 (motorista)
  blocked: number; // 0/1
  last_lat: number | null;
  last_lng: number | null;
}

export interface Vehicle {
  id: number;
  user_id: number;
  model: string;
  color: string;
  plate: string;
}

export interface DriverDocument {
  id: number;
  user_id: number;
  kind: DocumentKind;
  file_path: string;
  status: DocumentStatus;
  reason: string | null;
  created_at: string;
  reviewed_at: string | null;
}

export interface Tariff {
  id: number;
  city: string;
  category: string;
  flag: number;
  per_km: number;
  per_min: number;
  minimum: number;
  commission: number; // fração, ex. 0.15
}

export interface Quote {
  id: number;
  passenger_id: number;
  pickup_label: string;
  pickup_lat: number;
  pickup_lng: number;
  dropoff_label: string;
  dropoff_lat: number;
  dropoff_lng: number;
  category: string;
  distance_km: number;
  duration_min: number;
  fare: number;
  created_at: string;
}

export interface Offer {
  id: number;
  ride_id: number;
  driver_id: number;
  distance_km: number;
  eta_min: number;
  destination_region: string;
  duration_min: number;
  payout: number;
  expires_at: string;
  status: "pending" | "accepted" | "declined" | "expired";
}

export interface Ride {
  id: number;
  passenger_id: number;
  driver_id: number | null;
  quote_id: number;
  category: string;
  pickup_label: string;
  dropoff_label: string;
  dropoff_region: string;
  pickup_lat: number;
  pickup_lng: number;
  dropoff_lat: number;
  dropoff_lng: number;
  status: RideStatus;
  payment_method: PaymentMethod;
  fare: number;
  commission: number;
  net: number;
  distance_km: number;
  duration_min: number;
  code: string | null;
  code_attempts: number;
  search_radius_km: number;
  cancel_fee: number;
  cancel_reason: string | null;
  reference: string | null;
  created_at: string;
  accepted_at: string | null;
  arrived_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
}

export interface TripEvent {
  id: number;
  ride_id: number;
  type: string;
  actor_id: number | null;
  at: string;
  data: string | null;
}

export interface Message {
  id: number;
  ride_id: number;
  sender_id: number;
  body: string;
  at: string;
}

export interface Payment {
  id: number;
  ride_id: number;
  method: PaymentMethod;
  amount: number;
  status: PaymentStatus;
  provider_event_id: string | null;
  paid_at: string | null;
}

export interface Payout {
  id: number;
  driver_id: number;
  amount: number;
  period_start: string;
  period_end: string;
  created_at: string;
}

export interface Rating {
  id: number;
  ride_id: number;
  from_user: number;
  to_user: number;
  stars: number;
  comment: string | null;
  at: string;
}

export interface Ticket {
  id: number;
  user_id: number;
  ride_id: number | null;
  kind: "help" | "lost_item" | "dispute" | "incident";
  subject: string;
  body: string;
  status: "open" | "closed";
  created_at: string;
}

export interface AuditEntry {
  id: number;
  actor_id: number | null;
  action: string;
  data: string | null;
  at: string;
}

export interface EarningsRow {
  gross: number;
  commission: number;
  net: number;
  cash_received: number;
  pending_payout: number;
  rides: number;
}

export interface RideWithPeople extends Ride {
  passenger_name?: string;
  driver_name?: string;
  driver_rating?: number;
  vehicle?: Vehicle | null;
  payment?: Payment | null;
}

export type ServerEvent =
  | { type: "ride_update"; rideId: number; userIds: number[] }
  | { type: "offer_new"; driverId: number; offer: Offer }
  | { type: "driver_position"; rideId: number; userIds: number[]; lat: number; lng: number; etaMin: number }
  | { type: "message"; rideId: number; userIds: number[]; message: Message }
  | { type: "payment"; rideId: number; userIds: number[]; payment: Payment }
  | { type: "admin_update" };