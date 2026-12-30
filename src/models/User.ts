import mongoose, { Schema, Document, Model } from "mongoose";

export type UserRole = "ADMIN" | "EMPLOYEE";
export type PresenceStatus =
  | "Available"
  | "In Focus"
  | "In a Meeting"
  | "On Break"
  | "Offline";

export interface IUser extends Document {
  _id: mongoose.Types.ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  isActive: boolean;
  presenceStatus: PresenceStatus;
  presenceNote: string;
  presenceUpdatedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    name: {
      type: String,
      required: [true, "Name is required"],
      trim: true,
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: {
      type: String,
      required: [true, "Password hash is required"],
    },
    role: {
      type: String,
      enum: ["ADMIN", "EMPLOYEE"],
      default: "EMPLOYEE",
      required: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    presenceStatus: {
      type: String,
      enum: ["Available", "In Focus", "In a Meeting", "On Break", "Offline"],
      default: "Offline",
    },
    presenceNote: {
      type: String,
      default: "",
      trim: true,
    },
    presenceUpdatedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Prevent mongoose model overwrite error during Next.js hot reload
export const User: Model<IUser> =
  mongoose.models.User || mongoose.model<IUser>("User", UserSchema);
