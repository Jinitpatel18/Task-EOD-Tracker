import mongoose, { Schema, Document, Model } from "mongoose";

export type LeaveType = "Casual" | "Sick" | "Earned" | "Unpaid";
export type LeaveRequestStatus = "Pending" | "Approved" | "Rejected";

export interface ILeaveRequest extends Document {
  employee: mongoose.Types.ObjectId;
  leaveType: LeaveType;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  totalDays: number; // working days excluding weekends
  reason: string;
  status: LeaveRequestStatus;
  reviewedBy: mongoose.Types.ObjectId | null;
  reviewedAt: Date | null;
  adminComment: string;
  createdAt: Date;
  updatedAt: Date;
}

const LeaveRequestSchema = new Schema<ILeaveRequest>(
  {
    employee: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Employee is required"],
      index: true,
    },
    leaveType: {
      type: String,
      enum: ["Casual", "Sick", "Earned", "Unpaid"],
      default: "Casual",
      required: true,
    },
    startDate: {
      type: String,
      required: [true, "Start date is required"],
      index: true,
    },
    endDate: {
      type: String,
      required: [true, "End date is required"],
      index: true,
    },
    totalDays: {
      type: Number,
      required: true,
      min: 1,
    },
    reason: {
      type: String,
      required: [true, "Reason is required"],
      trim: true,
    },
    status: {
      type: String,
      enum: ["Pending", "Approved", "Rejected"],
      default: "Pending",
      index: true,
    },
    reviewedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    adminComment: {
      type: String,
      default: "",
      trim: true,
    },
  },
  { timestamps: true }
);

export const LeaveRequest: Model<ILeaveRequest> =
  mongoose.models.LeaveRequest ||
  mongoose.model<ILeaveRequest>("LeaveRequest", LeaveRequestSchema);
