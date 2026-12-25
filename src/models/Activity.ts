import mongoose, { Schema, Document, Model } from "mongoose";

export type ActivityAction =
  | "created"
  | "status_changed"
  | "assigned"
  | "updated"
  | "commented"
  | "mentioned"
  | "linked"
  | "unlinked"
  | "watched"
  | "sprint_changed"
  | "deleted";

export interface IActivity extends Document {
  _id: mongoose.Types.ObjectId;
  project: mongoose.Types.ObjectId;
  issue: mongoose.Types.ObjectId;
  actor: mongoose.Types.ObjectId;
  action: ActivityAction;
  field?: string;
  from?: string;
  to?: string;
  message: string;
  meta?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const ActivitySchema = new Schema<IActivity>(
  {
    project: {
      type: Schema.Types.ObjectId,
      ref: "Project",
      required: true,
      index: true,
    },
    issue: {
      type: Schema.Types.ObjectId,
      ref: "Issue",
      required: true,
      index: true,
    },
    actor: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    action: {
      type: String,
      required: true,
    },
    field: { type: String, default: "" },
    from: { type: String, default: "" },
    to: { type: String, default: "" },
    message: { type: String, required: true },
    meta: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

ActivitySchema.index({ issue: 1, createdAt: -1 });
ActivitySchema.index({ project: 1, createdAt: -1 });

export const Activity: Model<IActivity> =
  mongoose.models.Activity || mongoose.model<IActivity>("Activity", ActivitySchema);
