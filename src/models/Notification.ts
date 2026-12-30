import mongoose, { Schema, Document, Model } from "mongoose";

export type NotificationType =
  | "BLOCKER"
  | "EOD_REMINDER"
  | "LEAVE_UPDATE"
  | "TASK_ASSIGNED"
  | "SYSTEM";

export interface INotification extends Document {
  recipient: mongoose.Types.ObjectId;
  type: NotificationType;
  title: string;
  message: string;
  link: string;
  isRead: boolean;
  dedupeKey?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const NotificationSchema = new Schema<INotification>(
  {
    recipient: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: ["BLOCKER", "EOD_REMINDER", "LEAVE_UPDATE", "TASK_ASSIGNED", "SYSTEM"],
      default: "SYSTEM",
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
    },
    link: {
      type: String,
      default: "/",
      trim: true,
    },
    isRead: {
      type: Boolean,
      default: false,
      index: true,
    },
    dedupeKey: {
      type: String,
      default: null,
    },
  },
  { timestamps: true }
);

NotificationSchema.index(
  { recipient: 1, dedupeKey: 1 },
  { unique: true, partialFilterExpression: { dedupeKey: { $type: "string" } } }
);

export const Notification: Model<INotification> =
  mongoose.models.Notification ||
  mongoose.model<INotification>("Notification", NotificationSchema);
