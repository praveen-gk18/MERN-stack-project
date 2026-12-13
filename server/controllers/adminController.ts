import { Response } from "express";
import { AuthRequest } from "../middlewares/auth.js";
import pool from "../config/db.js";

// Get all restaurants for admin management
// GET /api/admin/restaurants
export const getAllRestaurants = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const { rows } = await pool.query(
      `SELECT
         r.id,
         r.id AS "_id",
         r.name,
         r.slug,
         r.description,
         r.cuisine,
         r.price_range AS "priceRange",
         r.rating::float AS rating,
         r.review_count AS "reviewCount",
         r.location,
         r.address,
         r.image,
         r.chef,
         r.tags,
         r.available_slots AS "availableSlots",
         r.featured,
         r.exclusive,
         r.status,
         r.total_seats AS "totalSeats",
         r.created_at AS "createdAt",
         r.updated_at AS "updatedAt",
         json_build_object(
           '_id', u.id,
           'id', u.id,
           'name', u.name,
           'email', u.email,
           'phone', u.phone
         ) AS owner
       FROM restaurants r
       JOIN users u ON r.owner_id = u.id
       ORDER BY r.created_at DESC`
    );

    res.json(rows);
  } catch (error: any) {
    console.error(error);
    res.status(400).json({ message: error.message });
  }
};

// Approve / reject a restaurant profile
// PUT /api/admin/restaurants/:id/approve
export const approveRestaurants = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const { status } = req.body;
    if (!status || !["approved", "rejected", "pending"].includes(status)) {
      res
        .status(400)
        .json({ message: "please provide a valid approval status" });
      return;
    }

    const { rows } = await pool.query(
      `UPDATE restaurants
       SET status = $1
       WHERE id = $2
       RETURNING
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
         updated_at AS "updatedAt"`,
      [status, req.params.id]
    );

    if (!rows[0]) {
      res.status(404).json({ message: "restaurant profile not found" });
      return;
    }

    res.json(rows[0]);
  } catch (error: any) {
    console.error(error);
    res.status(400).json({ message: error.message });
  }
};

// Get system statistics
// GET /api/admin/stats
export const getAdminStats = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const countsRes = await pool.query(`
      SELECT
        (SELECT COUNT(*)::int FROM users WHERE role = 'user') AS "totalUsers",
        (SELECT COUNT(*)::int FROM users WHERE role = 'owner') AS "totalOwners",
        (SELECT COUNT(*)::int FROM bookings) AS "totalBookings",
        (SELECT COUNT(*)::int FROM restaurants) AS "totalRestaurants"
    `);

    const { totalUsers, totalOwners, totalBookings, totalRestaurants } =
      countsRes.rows[0];

    const latestBookingsRes = await pool.query(
      `SELECT
         b.id,
         b.id AS "_id",
         b.date,
         b.time,
         b.guests,
         b.occasion,
         b.special_request AS "specialRequest",
         b.status,
         b.booking_id AS "bookingId",
         b.created_at AS "createdAt",
         b.updated_at AS "updatedAt",
         json_build_object(
           '_id', u.id,
           'id', u.id,
           'name', u.name,
           'email', u.email
         ) AS user,
         json_build_object(
           '_id', r.id,
           'id', r.id,
           'name', r.name
         ) AS restaurant
       FROM bookings b
       JOIN users u ON b.user_id = u.id
       JOIN restaurants r ON b.restaurant_id = r.id
       ORDER BY b.created_at DESC
       LIMIT 10`
    );

    res.json({
      users: {
        totalUsers,
        totalOwners,
        total: totalUsers + totalOwners,
      },
      restaurants: {
        total: totalRestaurants,
      },
      bookings: {
        total: totalBookings,
      },
      latestBookings: latestBookingsRes.rows,
    });
  } catch (error: any) {
    console.error(error);
    res.status(400).json({ message: error.message });
  }
};