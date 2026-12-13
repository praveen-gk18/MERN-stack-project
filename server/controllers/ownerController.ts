import { Response } from "express";
import crypto from "node:crypto";
import { AuthRequest } from "../middlewares/auth.js";
import pool from "../config/db.js";

// Shared SELECT / RETURNING projection matching frontend camelCase shape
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

// Helper function to upload buffer to Cloudinary
const uploadToCloudinary = async (
  fileBuffer: Buffer,
  mimetype = "image/jpeg"
): Promise<{ secure_url: string }> => {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME!;
  const apiKey = process.env.CLOUDINARY_API_KEY!;
  const apiSecret = process.env.CLOUDINARY_API_SECRET!;

  const timestamp = Math.floor(Date.now() / 1000);
  const folder = "quickdine";
  const signature = crypto
    .createHash("sha1")
    .update(`asset_folder=${folder}&timestamp=${timestamp}${apiSecret}`)
    .digest("hex");

  const base64Data = `data:${mimetype};base64,${fileBuffer.toString("base64")}`;

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        file: base64Data,
        api_key: apiKey,
        timestamp,
        asset_folder: folder,
        signature,
      }),
    }
  );

  const data = await response.json();
  if (!response.ok) {
    throw new Error(
      data?.error?.message || `Cloudinary upload failed (${response.status})`
    );
  }

  return { secure_url: data.secure_url };
};

// Get owner's restaurant
// GET /api/owner/restaurant
export const getOwnerRestaurant = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const ownerId = req.user?.id || req.user?._id;
    const { rows } = await pool.query(
      `SELECT ${RESTAURANT_SELECT}
       FROM restaurants
       WHERE owner_id = $1
       LIMIT 1`,
      [ownerId]
    );

    if (!rows[0]) {
      res.status(200).json(null);
      return;
    }

    res.json(rows[0]);
  } catch (error: any) {
    console.error(error);
    res.status(400).json({ message: error.message });
  }
};

// Create owner's restaurant (submitted as pending)
// POST /api/owner/restaurant
export const createOwnerRestaurant = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const ownerId = req.user?.id || req.user?._id;

    const existingRes = await pool.query(
      "SELECT id FROM restaurants WHERE owner_id = $1 LIMIT 1",
      [ownerId]
    );
    if (existingRes.rows.length > 0) {
      res
        .status(400)
        .json({ message: "You already have a restaurant registered" });
      return;
    }

    const {
      name,
      description,
      cuisine,
      priceRange,
      location,
      address,
      chef,
      tags,
      availableSlots,
      totalSeats,
    } = req.body;

    if (
      !name ||
      !description ||
      !cuisine ||
      !priceRange ||
      !address ||
      !chef ||
      !location
    ) {
      res.status(400).json({ message: "please provide all required fields" });
      return;
    }

    // Generate slug from name
    const slug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)+/g, "");

    const slugRes = await pool.query(
      "SELECT id FROM restaurants WHERE slug = $1 LIMIT 1",
      [slug]
    );
    if (slugRes.rows.length > 0) {
      res
        .status(400)
        .json({ message: "A restaurant with this name already exists" });
      return;
    }

    // Handle image upload
    let imageUrl = "";
    if (req.file) {
      const result = await uploadToCloudinary(
        req.file.buffer,
        req.file.mimetype
      );
      imageUrl = result.secure_url;
    }

    // Parse tags and slots into string arrays
    const parsedTags: string[] =
      typeof tags === "string"
        ? tags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean)
        : Array.isArray(tags)
        ? tags
        : [];

    const parsedSlots: string[] =
      typeof availableSlots === "string"
        ? availableSlots
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : Array.isArray(availableSlots)
        ? availableSlots
        : ["17:00", "18:00", "19:00", "20:00", "21:00"];

    const { rows } = await pool.query(
      `INSERT INTO restaurants (
         name, slug, description, cuisine, price_range, location, address, chef,
         image, tags, available_slots, total_seats, owner_id, status
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::text[], $11::text[], $12, $13, 'pending')
       RETURNING ${RESTAURANT_SELECT}`,
      [
        name.trim(),
        slug,
        description,
        cuisine.trim(),
        priceRange,
        location.trim(),
        address,
        chef,
        imageUrl,
        parsedTags,
        parsedSlots,
        totalSeats ? Number(totalSeats) : 20,
        ownerId,
      ]
    );

    res.status(201).json(rows[0]);
  } catch (error: any) {
    console.error(error);
    res.status(400).json({ message: error.message });
  }
};

// Update owner's restaurant
// PUT /api/owner/restaurant
export const updateOwnerRestaurant = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const ownerId = req.user?.id || req.user?._id;
    const existingRes = await pool.query(
      `SELECT ${RESTAURANT_SELECT}
       FROM restaurants
       WHERE owner_id = $1
       LIMIT 1`,
      [ownerId]
    );
    const restaurant = existingRes.rows[0];

    if (!restaurant) {
      res.status(404).json({ message: "restaurant profile not found" });
      return;
    }

    const {
      name,
      description,
      cuisine,
      priceRange,
      location,
      address,
      chef,
      tags,
      availableSlots,
      totalSeats,
    } = req.body;

    const updatedTags = tags
      ? typeof tags === "string"
        ? tags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean)
        : tags
      : restaurant.tags;

    const updatedSlots = availableSlots
      ? typeof availableSlots === "string"
        ? availableSlots
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : availableSlots
      : restaurant.availableSlots;

    let updatedImage = restaurant.image;
    if (req.file) {
      const result = await uploadToCloudinary(
        req.file.buffer,
        req.file.mimetype
      );
      updatedImage = result.secure_url;
    }

    const { rows } = await pool.query(
      `UPDATE restaurants
       SET
         name = $1,
         description = $2,
         cuisine = $3,
         price_range = $4,
         location = $5,
         address = $6,
         chef = $7,
         total_seats = $8,
         tags = $9::text[],
         available_slots = $10::text[],
         image = $11
       WHERE id = $12
       RETURNING ${RESTAURANT_SELECT}`,
      [
        name ? name.trim() : restaurant.name,
        description || restaurant.description,
        cuisine ? cuisine.trim() : restaurant.cuisine,
        priceRange || restaurant.priceRange,
        location ? location.trim() : restaurant.location,
        address || restaurant.address,
        chef || restaurant.chef,
        totalSeats ? Number(totalSeats) : restaurant.totalSeats,
        updatedTags,
        updatedSlots,
        updatedImage,
        restaurant.id,
      ]
    );

    res.json(rows[0]);
  } catch (error: any) {
    console.error(error);
    res.status(400).json({ message: error.message });
  }
};

// Get bookings for owner's restaurant
// GET /api/owner/bookings
export const getOwnerBookings = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const ownerId = req.user?.id || req.user?._id;
    const restRes = await pool.query(
      "SELECT id FROM restaurants WHERE owner_id = $1",
      [ownerId]
    );

    if (restRes.rows.length === 0) {
      res.status(404).json({ message: "restaurant profile not found" });
      return;
    }

    const restaurantIds = restRes.rows.map((r) => r.id);

    const { rows } = await pool.query(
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
           'email', u.email,
           'phone', u.phone
         ) AS user,
         json_build_object(
           '_id', r.id,
           'id', r.id,
           'name', r.name
         ) AS restaurant
       FROM bookings b
       JOIN users u ON b.user_id = u.id
       JOIN restaurants r ON b.restaurant_id = r.id
       WHERE b.restaurant_id = ANY($1::uuid[])
       ORDER BY b.date DESC, b.time DESC`,
      [restaurantIds]
    );

    res.json(rows);
  } catch (error: any) {
    console.error(error);
    res.status(400).json({ message: error.message });
  }
};

// Update status of a booking
// PUT /api/owner/bookings/:id/status
export const updateBookingStatus = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const { status } = req.body;
    if (!status || !["confirmed", "cancelled", "completed"].includes(status)) {
      res
        .status(400)
        .json({ message: "please enter a valid booking status" });
      return;
    }

    // Verify booking exists and fetch restaurant owner in one query
    const checkRes = await pool.query(
      `SELECT b.id, r.owner_id
       FROM bookings b
       JOIN restaurants r ON b.restaurant_id = r.id
       WHERE b.id = $1
       LIMIT 1`,
      [req.params.id]
    );
    const record = checkRes.rows[0];

    if (!record) {
      res.status(404).json({ message: "booking not found" });
      return;
    }

    const ownerId = String(req.user?.id || req.user?._id);
    if (String(record.owner_id) !== ownerId) {
      res
        .status(401)
        .json({ message: "not authorized to manage this booking" });
      return;
    }

    const { rows } = await pool.query(
      `UPDATE bookings
       SET status = $1
       WHERE id = $2
       RETURNING
         id,
         id AS "_id",
         user_id AS user,
         restaurant_id AS restaurant,
         date,
         time,
         guests,
         occasion,
         special_request AS "specialRequest",
         status,
         booking_id AS "bookingId",
         created_at AS "createdAt",
         updated_at AS "updatedAt"`,
      [status, req.params.id]
    );

    res.json(rows[0]);
  } catch (error: any) {
    console.error(error);
    res.status(400).json({ message: error.message });
  }
};