import { Request, Response } from "express"
import  jwt  from "jsonwebtoken";
import { User } from "../models/user.js";
import bcrypt from "bcrypt";
import { AuthRequest } from "../middlewares/auth.js";
// helper to create jwt token
const generateToken = (id:string) => {
    return jwt.sign({id}, process.env.JWT_SECRET as string, {expiresIn:"30d"});
}

// register a new user
// POST/api/auth/register

export const registerUser = async(req:Request, res:Response):Promise<void> => {
    try{
        const {name, email, password, phone, role} = req.body;
        if(!name || !email || !password){
            res.status(400).json({message:"please enter all required fields"})
            return;
        }

        // check if user exists
        const userExists = await User.findOne({email});
        if(userExists){
            res.status(400).json({message:"use already exists"})
            return;
        }

        // hash salt
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt)
            
        // create user
        const user = await User.create({
            name, 
            email,
            password:hashedPassword,
            phone,
            role,
        })

        if(user){
            res.status(201).json({
                _id:user._id,
                name:user.name,
                email:user.email,
                phone:user.phone,
                role:user.role,
                token:generateToken(user._id.toString())
            })

        }
        else{
            res.status(400).json({message: "Invalid user data"})
        }

    }
    catch(error: any){
        console.error(error);
        res.status(400).json({message : error.message});
    }
}

// authenticate a user & get token
// POST/api/auth/login

export const loginUser = async(req:Request, res:Response):Promise<void> => {
    try{
        const {email, password} = req.body;
        if(!email || !password){
            res.status(400).json({message:"please provide email and password"})
            return;
        }

        // check if user exists
        const userExists = await User.findOne({email});
        if(userExists){
            res.status(400).json({message:"use already exists"})
            return;
        }

        // hash salt
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt)
            
        // check for user
        const user = await User.findOne({email})
        if(!user){
            res.status(400).json({message : "Invalid email or password"});
            return;
        }

        // check if password matches
        const isMatch = await bcrypt.compare(password, user.password || "");
        if(!isMatch){
            res.status(400).json({message : "Invalid email or password"});
            return;
        }

        res.json({
            _id:user._id,
            name:user.name,
            email:user.email,
            phone:user.phone,
            role:user.role,
            token:generateToken(user._id.toString())
        })
        
    }
    catch(error:any){
        console.error(error);
        res.status(400).json({message : error.message});
    }
}

// get user profile
// POST/api/auth/me
// @access private
export const getMe = async(req:AuthRequest, res:Response):Promise<void> => {
    try{
        if(!req.user){
            res.status(401).json({message: "Not authorized"});
            return;
        }
    }
    catch(error:any){
        res.status(400).json({message:error.message});
    }
}