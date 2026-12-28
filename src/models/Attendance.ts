import mongoose, { Schema, Document, Model } from "mongoose";

export interface IAttendance extends Document {
  employee: mongoose.Types.ObjectId;
  date: string; // YYYY-MM-DD
  checkInTime: string | null; // HH:MM (24h)
  checkOutTime: string | null; // HH:MM (24h)
  status: "Present" | "Leave" | "Absent";
  hoursWorked: number;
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
      enum: ["Present", "Leave", "Absent"],
      default: "Present",
    },
    hoursWorked: {
      type: Number,
      default: 0,
    },
    note: {
      type: String,
      default: "",
    },
  },
  { timestamps: true }
);

AttendanceSchema.index({ employee: 1, date: 1 }, { unique: true });

AttendanceSchema.pre<IAttendance>("save", function (next) {
  if (this.checkInTime && this.checkOutTime && this.status !== "Leave") {
    this.status = "Present";
  }
  next();
});

export const Attendance: Model<IAttendance> =
  mongoose.models.Attendance ||
  mongoose.model<IAttendance>("Attendance", AttendanceSchema);
