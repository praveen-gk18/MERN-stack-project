import { Response } from "express";
import { AuthRequest } from "../middlewares/auth.js";
import { Restaurant } from "../models/Restaurant.js";
import { Booking } from "../models/booking.js";



// create a new booking
// POST/api/bookings
//@access private
export const createBooking = async(req:AuthRequest, res:Response):Promise<void> =>{
    try{
        const {restaurantId, date, time, guests, occasion, specialRequest} = req.body;
        if(!restaurantId || !time || !date || !guests){
            res.status(400).json({message:"please provide all required reservation details"});
            return;
        }

        // if reversation exists
        const restaurant = await Restaurant.findById(restaurantId);
        if(!restaurant){
            res.status(404).json({message:"restaurant not found"});
            return;
        }

        // verify restaurant is approved
        if(restaurant.status !== "approved"){
            res.status(400).json({message:"reservations are not open for thi restaurant yet"});
            return;
        }

        // verify restaurant availability
        const requestedGuests = Number(guests);
        const existingBookings = await Booking.find({
            restaurant : restaurantId,
            date:new Date(date),
            time,
            status:"confirmed"
        })

        const bookedSeats = existingBookings.reduce((sum, b) => sum+b.guests, 0);
        const totalSeats = restaurant.totalSeats || 20;
        const availableSeats = totalSeats - bookedSeats;
        if(requestedGuests > availableSeats){
            res.status(400).json({message:`unable to reserve. only ${availableSeats} seats are available
                for this time slot.`});
            
        }

        const booking = await Booking.create({
            user:req.user?._id,
            restaurant:restaurantId,
            date:new Date(date),
            time, 
            guests:Number(guests),
            occasion,
            specialRequest,
            status:"confirmed",
        })

        // populate restaurant info before returning
        const populateBooking = await booking.populate("restaurant", "name location image address");
        res.status(201).json(populateBooking);
    }catch(error: any){
        console.error(error);
        res.status(400).json({message:error.message});
    }
}

// get logged in user bookings
// POST/api/bookings/my
//@access private
export const getMyBookings = async(req:AuthRequest, res:Response):Promise<void> =>{
    try{
        const bookings = await Booking.find({user:req.user?._id}).populate("restaurant",
            "name location image address slug").sort({date:-1, time:-1})
        res.json(bookings);
    }catch(error: any){
        console.error(error);
        res.status(400).json({message:error.message});
    }
}

// cancel a booking
// POST/api/bookings/:id/cancel
//@access private
export const cancelBooking = async(req:AuthRequest, res:Response):Promise<void> =>{
    try{
        const booking = await Booking.findById(req.params.id);
        if(!booking){
            res.status(404).json({message:"booking not found"})
            return;
        }

        // verify user owns the booking
        if(booking.user.toString()!==req.user?._id.toString()){
            res.status(401).json({message:"not authorized to cancel this booking"})
            return;
        }

        booking.status = "cancelled";
        await booking.save();
        const populateBooking = await booking.populate("restaurant", "name location image address");
        res.json(populateBooking);
    }catch(error: any){
        console.error(error);
        res.status(400).json({message:error.message});
    }
}
