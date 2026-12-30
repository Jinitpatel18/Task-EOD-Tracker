import mongoose, { Schema, Document, Model } from "mongoose";

export type AttendanceStatus = "Present" | "Half Day" | "Leave" | "Absent";

export interface IAttendance extends Document {
  employee: mongoose.Types.ObjectId;
  date: string; // YYYY-MM-DD (IST)
  checkInTime: string | null; // HH:MM (24h)
  checkOutTime: string | null; // HH:MM (24h)
  status: AttendanceStatus;
  hoursWorked: number; // net hours after deducting breakMinutes
  breakMinutes: number;
  activeBreakStartAt: Date | null;
  lastActiveAt: Date | null;
  autoCheckedOut: boolean;
  note?: string;
  createdAt: Date;
  updatedAt: Date;
}

const AttendanceSchema = new Schema<IAttendance>(
  {
    employee: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Employee is required"],
      index: true,
    },
    date: {
      type: String,
      required: [true, "Date is required"],
      index: true,
    },
    checkInTime: {
      type: String,
      default: null,
    },
    checkOutTime: {
      type: String,
      default: null,
    },
    status: {
      type: String,
      enum: ["Present", "Half Day", "Leave", "Absent"],
      default: "Present",
    },
    hoursWorked: {
      type: Number,
      default: 0,
    },
    breakMinutes: {
      type: Number,
      default: 0,
    },
    activeBreakStartAt: {
      type: Date,
      default: null,
    },
    lastActiveAt: {
      type: Date,
      default: null,
    },
    autoCheckedOut: {
      type: Boolean,
      default: false,
    },
    note: {
      type: String,
      default: "",
    },
  },
  { timestamps: true }
);

AttendanceSchema.index({ employee: 1, date: 1 }, { unique: true });

export const Attendance: Model<IAttendance> =
  mongoose.models.Attendance ||
  mongoose.model<IAttendance>("Attendance", AttendanceSchema);
