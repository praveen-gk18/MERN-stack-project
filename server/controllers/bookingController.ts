import { Response } from "express";
import crypto from "crypto";
import { AuthRequest } from "../middlewares/auth.js";
import pool from "../config/db.js";

// Create a new booking
// POST /api/bookings
// @access private
export const createBooking = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const { restaurantId, date, time, guests, occasion, specialRequest } =
      req.body;
    if (!restaurantId || !time || !date || !guests) {
      res
        .status(400)
        .json({ message: "please provide all required reservation details" });
      return;
    }

    // Check if restaurant exists
    const restRes = await pool.query(
      `SELECT id, name, location, image, address, status, total_seats AS "totalSeats"
       FROM restaurants
       WHERE id = $1
       LIMIT 1`,
      [restaurantId]
    );
    const restaurant = restRes.rows[0];

    if (!restaurant) {
      res.status(404).json({ message: "restaurant not found" });
      return;
    }

    // Verify restaurant is approved
    if (restaurant.status !== "approved") {
      res
        .status(400)
        .json({ message: "reservations are not open for this restaurant yet" });
      return;
    }

    // Verify restaurant availability
    const requestedGuests = Number(guests);
    const bookingDate = new Date(date).toISOString().split("T")[0];

    const seatsRes = await pool.query(
      `SELECT COALESCE(SUM(guests), 0)::int AS "bookedSeats"
       FROM bookings
       WHERE restaurant_id = $1 AND date = $2::date AND time = $3 AND status = 'confirmed'`,
      [restaurantId, bookingDate, time]
    );
    const bookedSeats = seatsRes.rows[0].bookedSeats;
    const totalSeats = restaurant.totalSeats || 20;
    const availableSeats = totalSeats - bookedSeats;

    if (requestedGuests > availableSeats) {
      res.status(400).json({
        message: `unable to reserve. only ${availableSeats} seats are available for this time slot.`,
      });
      return;
    }

    // Generate unique booking ID (replaces Mongoose pre-save hook)
    const bookingId = `GR-${crypto
      .randomBytes(4)
      .toString("hex")
      .toUpperCase()}`;

    const insertRes = await pool.query(
      `INSERT INTO bookings (
         user_id, restaurant_id, date, time, guests, occasion, special_request, status, booking_id
       )
       VALUES ($1, $2, $3::date, $4, $5, $6, $7, 'confirmed', $8)
       RETURNING
         id,
         id AS "_id",
         user_id AS user,
         date,
         time,
         guests,
         occasion,
         special_request AS "specialRequest",
         status,
         booking_id AS "bookingId",
         created_at AS "createdAt",
         updated_at AS "updatedAt"`,
      [
        req.user?.id || req.user?._id,
        restaurantId,
        bookingDate,
        time,
        requestedGuests,
        occasion ? occasion.trim() : null,
        specialRequest ? specialRequest.trim() : null,
        bookingId,
      ]
    );

    const newBooking = insertRes.rows[0];

    res.status(201).json({
      ...newBooking,
      restaurant: {
        _id: restaurant.id,
        id: restaurant.id,
        name: restaurant.name,
        location: restaurant.location,
        image: restaurant.image,
        address: restaurant.address,
      },
    });
  } catch (error: any) {
    console.error(error);
    res.status(400).json({ message: error.message });
  }
};

// Get logged in user bookings
// GET /api/bookings/my
// @access private
export const getMyBookings = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const userId = req.user?.id || req.user?._id;
    const { rows } = await pool.query(
      `SELECT
         b.id,
         b.id AS "_id",
         b.user_id AS user,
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
           '_id', r.id,
           'id', r.id,
           'name', r.name,
           'location', r.location,
           'image', r.image,
           'address', r.address,
           'slug', r.slug
         ) AS restaurant
       FROM bookings b
       JOIN restaurants r ON b.restaurant_id = r.id
       WHERE b.user_id = $1
       ORDER BY b.date DESC, b.time DESC`,
      [userId]
    );
    res.json(rows);
  } catch (error: any) {
    console.error(error);
    res.status(400).json({ message: error.message });
  }
};

// Cancel a booking
// PATCH/POST /api/bookings/:id/cancel
// @access private
export const cancelBooking = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const existingRes = await pool.query(
      "SELECT id, user_id FROM bookings WHERE id = $1 LIMIT 1",
      [req.params.id]
    );
    const booking = existingRes.rows[0];

    if (!booking) {
      res.status(404).json({ message: "booking not found" });
      return;
    }

    const userId = String(req.user?.id || req.user?._id);
    if (String(booking.user_id) !== userId) {
      res
        .status(401)
        .json({ message: "not authorized to cancel this booking" });
      return;
    }

    const { rows } = await pool.query(
      `WITH updated AS (
         UPDATE bookings
         SET status = 'cancelled'
         WHERE id = $1
         RETURNING *
       )
       SELECT
         u.id,
         u.id AS "_id",
         u.user_id AS user,
         u.date,
         u.time,
         u.guests,
         u.occasion,
         u.special_request AS "specialRequest",
         u.status,
         u.booking_id AS "bookingId",
         u.created_at AS "createdAt",
         u.updated_at AS "updatedAt",
         json_build_object(
           '_id', r.id,
           'id', r.id,
           'name', r.name,
           'location', r.location,
           'image', r.image,
           'address', r.address
         ) AS restaurant
       FROM updated u
       JOIN restaurants r ON u.restaurant_id = r.id`,
      [req.params.id]
    );

    res.json(rows[0]);
  } catch (error: any) {
    console.error(error);
    res.status(400).json({ message: error.message });
  }
};