export interface IUser {
  id: string;
  _id?: string;
  name: string;
  email: string;
  password?: string;
  phone?: string;
  role: "user" | "admin" | "owner";
  created_at: Date;
  updated_at: Date;
}