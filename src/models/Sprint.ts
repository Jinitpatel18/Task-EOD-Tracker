import mongoose, { Schema, Document, Model } from "mongoose";

export type SprintStatus = "planned" | "active" | "completed";

export interface ISprint extends Document {
  _id: mongoose.Types.ObjectId;
  project: mongoose.Types.ObjectId;
  name: string;
  goal: string;
  status: SprintStatus;
  startDate?: Date | null;
  endDate?: Date | null;
  completedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const SprintSchema = new Schema<ISprint>(
  {
    project: {
      type: Schema.Types.ObjectId,
      ref: "Project",
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: [true, "Sprint name is required"],
      trim: true,
    },
    goal: {
      type: String,
      default: "",
    },
    status: {
      type: String,
      enum: ["planned", "active", "completed"],
      default: "planned",
      index: true,
    },
    startDate: { type: Date, default: null },
    endDate: { type: Date, default: null },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

SprintSchema.index({ project: 1, status: 1 });

export const Sprint: Model<ISprint> =
  mongoose.models.Sprint || mongoose.model<ISprint>("Sprint", SprintSchema);
