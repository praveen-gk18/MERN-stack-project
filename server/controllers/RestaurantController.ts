import { Request, Response } from "express";
import pool from "../config/db.js";
import jwt from "jsonwebtoken";

// Shared SELECT column list mapping PostgreSQL columns to frontend camelCase shape
const RESTAURANT_SELECT = `
  id,
  id AS "_id",
  name,
  slug,
  description,
  cuisine,
  price_range AS "priceRange",
  rating::float AS rating,
  review_count AS "reviewCount",
  location,
  address,
  image,
  chef,
  tags,
  available_slots AS "availableSlots",
  featured,
  exclusive,
  owner_id AS owner,
  status,
  total_seats AS "totalSeats",
  created_at AS "createdAt",
  updated_at AS "updatedAt"
`;

// Get all restaurants with search and filters
// GET /api/restaurants
export const getRestaurants = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { search, priceRange, rating, location, sort } = req.query;

    const conditions: string[] = [`status = 'approved'`];
    const params: any[] = [];

    if (search) {
      params.push(`%${String(search)}%`);
      const idx = params.length;
      conditions.push(
        `(name ILIKE $${idx} OR array_to_string(tags, ' ') ILIKE $${idx} OR location ILIKE $${idx})`
      );
    }

    if (priceRange) {
      const prices = Array.isArray(priceRange)
        ? priceRange.map(String)
        : [String(priceRange)];
      params.push(prices);
      conditions.push(`price_range = ANY($${params.length}::text[])`);
    }

    if (rating) {
      params.push(parseFloat(rating as string));
      conditions.push(`rating >= $${params.length}`);
    }

    if (location) {
      params.push(`%${String(location)}%`);
      conditions.push(`location ILIKE $${params.length}`);
    }

    let orderBy = "created_at DESC";
    if (sort === "rating") {
      orderBy = "rating DESC";
    } else if (sort === "price_low") {
      orderBy = "LENGTH(price_range) ASC";
    } else if (sort === "price_high") {
      orderBy = "LENGTH(price_range) DESC";
    }

    const query = `
      SELECT ${RESTAURANT_SELECT}
      FROM restaurants
      WHERE ${conditions.join(" AND ")}
      ORDER BY ${orderBy}
    `;

    const { rows } = await pool.query(query, params);
    res.json(rows);
  } catch (error: any) {
    console.error(error);
    res.status(400).json({ message: error.message });
  }
};

// Get featured and exclusive restaurants
// GET /api/restaurants/featured
export const getFeaturedRestaurants = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { rows } = await pool.query(
      `SELECT ${RESTAURANT_SELECT}
       FROM restaurants
       WHERE status = 'approved' AND (featured = true OR exclusive = true)
       ORDER BY created_at DESC
       LIMIT 6`
    );
    res.json(rows);
  } catch (error: any) {
    console.error("get featured restaurants error: ", error);
    res.status(500).json({ message: "server error" });
  }
};

// Get single restaurant by slug
// GET /api/restaurants/:slug
export const getRestaurantsBySlug = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { rows } = await pool.query(
      `SELECT ${RESTAURANT_SELECT}
       FROM restaurants
       WHERE slug = $1
       LIMIT 1`,
      [req.params.slug]
    );

    const restaurant = rows[0];
    if (!restaurant) {
      res.status(404).json({ message: "Restaurant not found" });
      return;
    }

    // If not approved, verify authorization (owner or admin)
    if (restaurant.status !== "approved") {
      let isAuthorized = false;
      if (
        req.headers.authorization &&
        req.headers.authorization.startsWith("Bearer")
      ) {
        try {
          const token = req.headers.authorization.split(" ")[1];
          const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET as string
          ) as { id: string };

          const userRes = await pool.query(
            "SELECT id, role FROM users WHERE id = $1 LIMIT 1",
            [decoded.id]
          );
          const user = userRes.rows[0];

          if (
            user &&
            (user.role === "admin" ||
              (user.role === "owner" &&
                String(restaurant.owner) === String(user.id)))
          ) {
            isAuthorized = true;
          }
        } catch (err) {
          // Ignore token verify error
        }
      }

      if (!isAuthorized) {
        res
          .status(404)
          .json({ message: "Restaurant not found or pending approval" });
        return;
      }
    }

    res.json(restaurant);
  } catch (error: any) {
    console.error(error);
    res.status(400).json({ message: error.message });
  }
};

// Get dynamic seat availability for slots
// GET /api/restaurants/:id/availability
export const getRestaurantsAvailability = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { date } = req.query;
    if (!date) {
      res.status(400).json({ message: "please provide a date" });
      return;
    }

    const restRes = await pool.query(
      `SELECT id, available_slots AS "availableSlots", total_seats AS "totalSeats"
       FROM restaurants
       WHERE id = $1
       LIMIT 1`,
      [req.params.id]
    );
    const restaurant = restRes.rows[0];

    if (!restaurant) {
      res.status(404).json({ message: "Restaurant not found" });
      return;
    }

    // Normalize date string (YYYY-MM-DD) for PostgreSQL DATE comparison
    const bookingDate = new Date(date as string).toISOString().split("T")[0];

    const bookingsRes = await pool.query(
      `SELECT time, guests
       FROM bookings
       WHERE restaurant_id = $1 AND date = $2::date AND status = 'confirmed'`,
      [restaurant.id, bookingDate]
    );
    const bookings = bookingsRes.rows;

    const availability = (restaurant.availableSlots || []).map(
      (slot: string) => {
        const bookedSeats = bookings
          .filter((b) => b.time === slot)
          .reduce((sum, b) => sum + Number(b.guests), 0);
        const totalSeats = restaurant.totalSeats || 20;
        const availableSeats = Math.max(0, totalSeats - bookedSeats);
        return {
          time: slot,
          availableSeats,
          isAvailable: availableSeats > 0,
        };
      }
    );

    res.json(availability);
  } catch (error: any) {
    console.error(error);
    res.status(400).json({ message: error.message });
  }
};