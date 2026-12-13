export interface IBooking {
  id: string;
  _id?: string;
  user_id: string;
  restaurant_id: string;
  date: string | Date;
  time: string;
  guests: number;
  occasion?: string;
  special_request?: string;
  status: "confirmed" | "cancelled" | "completed";
  booking_id: string;
  created_at: Date;
  updated_at: Date;
}