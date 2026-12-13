export interface IRestaurant {
  id: string;
  _id?: string;
  name: string;
  slug: string;
  description: string;
  cuisine: string;
  price_range: "$" | "$$" | "$$$" | "$$$$";
  rating: number;
  review_count: number;
  location: string;
  address: string;
  image: string;
  chef: string;
  tags: string[];
  available_slots: string[];
  featured: boolean;
  exclusive: boolean;
  owner_id: string;
  status: "pending" | "approved" | "rejected";
  total_seats: number;
  created_at: Date;
  updated_at: Date;
}