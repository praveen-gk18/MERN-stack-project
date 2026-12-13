import { Request, Response } from "express";
import jwt from "jsonwebtoken";
import pool from "../config/db.js";
import { IUser } from "../models/user.js";
import bcrypt from "bcrypt";
import { AuthRequest } from "../middlewares/auth.js";

// Helper to create JWT token
const generateToken = (id: string) => {
  return jwt.sign({ id }, process.env.JWT_SECRET as string, {
    expiresIn: "30d",
  });
};

// Register a new user
// POST /api/auth/register
export const registerUser = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { name, email, password, phone, role } = req.body;
    if (!name || !email || !password) {
      res.status(400).json({ message: "please enter all required fields" });
      return;
    }

    if (password.length < 6) {
      res
        .status(400)
        .json({ message: "Password must be at least 6 characters" });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const trimmedName = name.trim();
    const trimmedPhone = phone ? phone.trim() : null;

    // Check if user exists
    const existingResult = await pool.query(
      "SELECT id FROM users WHERE email = $1 LIMIT 1",
      [normalizedEmail]
    );
    if (existingResult.rows.length > 0) {
      res.status(400).json({ message: "user already exists" });
      return;
    }

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Create user (defaults role to 'user' if undefined)
    const { rows } = await pool.query<IUser>(
      `INSERT INTO users (name, email, password, phone, role)
       VALUES ($1, $2, $3, $4, COALESCE($5, 'user'))
       RETURNING id, name, email, phone, role`,
      [trimmedName, normalizedEmail, hashedPassword, trimmedPhone, role || null]
    );

    const user = rows[0];
    if (user) {
      res.status(201).json({
        _id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        token: generateToken(user.id),
      });
    } else {
      res.status(400).json({ message: "Invalid user data" });
    }
  } catch (error: any) {
    console.error(error);
    res.status(400).json({ message: error.message });
  }
};

// Authenticate a user & get token
// POST /api/auth/login
export const loginUser = async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      res.status(400).json({ message: "please provide email and password" });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();

    // Check for user
    const { rows } = await pool.query<IUser>(
      "SELECT id, name, email, password, phone, role FROM users WHERE email = $1 LIMIT 1",
      [normalizedEmail]
    );
    const user = rows[0];

    if (!user) {
      res.status(400).json({ message: "Invalid email or password" });
      return;
    }

    // Check if password matches
    const isMatch = await bcrypt.compare(password, user.password || "");
    if (!isMatch) {
      res.status(400).json({ message: "Invalid email or password" });
      return;
    }

    res.json({
      _id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      token: generateToken(user.id),
    });
  } catch (error: any) {
    console.error(error);
    res.status(400).json({ message: error.message });
  }
};

// Get user profile
// GET /api/auth/me
// @access private
export const getMe = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).json({ message: "Not authorized" });
      return;
    }
    res.status(200).json(req.user);
  } catch (error: any) {
    res.status(400).json({ message: error.message });
  }
};