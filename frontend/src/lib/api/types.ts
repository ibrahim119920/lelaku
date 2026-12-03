// Tipe response backend. Kontrak lengkap: integration-docs/*.md

export type TripStatus = "published" | "ongoing" | "completed" | "cancelled";
export type RideRequestStatus = "pending" | "accepted" | "rejected" | "cancelled";
export type RatingRoleContext = "driver_to_passenger" | "passenger_to_driver";

export type LatLng = { lat: number; lng: number };

/** Hasil geocoding: koordinat plus judul, subjudul, dan kota/kabupaten. */
export type GeocodedLocation = LatLng & {
  label: string;
  title: string;
  subtitle: string | null;
  city: string | null;
};

export type Trip = {
  trip_id: string;
  driver_id: string;
  vehicle_id: string;
  origin: LatLng;
  destination: LatLng;
  origin_label: string | null;
  origin_subtitle: string | null;
  destination_label: string | null;
  destination_subtitle: string | null;
  departure_time: string;
  available_seats: number;
  status: TripStatus;
  estimated_total_cost: number;
  cost_per_seat: number;
};

/** Trip hasil pencarian beserta kecocokannya terhadap kueri (bisa null bila tanpa filter). */
export type SearchedTrip = Trip & {
  origin_distance_km: number | null;
  destination_distance_km: number | null;
  time_diff_minutes: number | null;
  score: number | null;
};

export type DriverInfo = {
  user_id: string;
  name: string;
  profile_photo: string | null;
  avg_rating_driver: number;
  total_ratings_driver: number;
};

export type VehicleType = "car" | "motorcycle";

/** Kendaraan milik user sendiri (GET /vehicles). */
export type Vehicle = {
  vehicle_id: string;
  driver_id: string;
  type: VehicleType;
  brand: string;
  model: string;
  plate_number: string;
  capacity: number;
};

export type VehicleInfo = {
  vehicle_id: string;
  type: string;
  brand: string;
  model: string;
  plate_number: string;
  capacity: number;
};

export type TripDetail = Trip & { driver: DriverInfo; vehicle: VehicleInfo };

export type RiskLevel = "low" | "medium" | "high";

export type TripRisk = {
  trip_id: string;
  risk_level: RiskLevel;
  risk_score: number;
  probabilities: Record<RiskLevel, number>;
  road_ksi_prob: number;
  top_factors: { feature: string; message: string; impact: number }[];
  model_version: string;
};

export type JoinedTrip = Trip & { member_status: "active" | "cancelled" };

export type RecommendedTrip = {
  trip: Trip;
  origin_distance_km: number;
  destination_distance_km: number;
  time_diff_minutes: number;
  score: number;
};

export type TripMember = {
  user_id: string;
  name: string;
  profile_photo: string | null;
  role: "driver" | "passenger";
  trip_member_id: string | null;
  status: string;
};

export type RideRequest = {
  request_id: string;
  trip_id: string;
  requester_id: string;
  pickup: string;
  status: RideRequestStatus;
  created_at: string;
};

export type RideRequestWithRequester = RideRequest & {
  requester: {
    user_id: string;
    name: string;
    profile_photo: string | null;
    avg_rating: number;
    total_ratings: number;
  };
};

export type MyRideRequest = RideRequest & {
  trip: Trip;
};

export type Message = {
  message_id: string;
  trip_id: string;
  sender_id: string;
  sender_name: string;
  content: string;
  sent_at: string;
};

export type Rating = {
  rating_id: string;
  trip_id: string;
  rater_id: string;
  rated_user_id: string;
  role_context: RatingRoleContext;
  score: number;
};

export type MapPickup = {
  request_id: string;
  requester_id: string;
  requester_name: string;
  status: string;
  pickup: string;
  location: LatLng | null;
  is_mine: boolean;
};

export type TripMapData = {
  trip_id: string;
  status: TripStatus;
  origin: LatLng;
  destination: LatLng;
  route_distance_km: number;
  route_geometry: "straight_line";
  bounds: { min_lat: number; max_lat: number; min_lng: number; max_lng: number };
  pickups: MapPickup[];
};

export type DriverLocation = {
  lat: number;
  lng: number;
  accuracy_m: number | null;
  recorded_at: string;
};

export type ParticipantLocation = {
  user_id: string;
  lat: number;
  lng: number;
  accuracy_m: number | null;
  recorded_at: string;
};

export type LiveLocations = {
  trip_id: string;
  status: TripStatus;
  driver: DriverLocation | null;
  participants: ParticipantLocation[];
};
