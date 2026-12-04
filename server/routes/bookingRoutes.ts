import { Router } from "express";
import { protect } from "../middlewares/auth.js";
import { cancelBooking, createBooking, getMyBookings } from "../controllers/bookingController.js";



const bookingRouter = Router();
bookingRouter.get("/", protect, createBooking);
bookingRouter.get("/my", protect, getMyBookings);
bookingRouter.get("/:id/cancel", protect, cancelBooking);

export default bookingRouter;