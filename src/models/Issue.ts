import mongoose, { Schema, Document, Model } from "mongoose";

export type IssueType = "Task" | "Bug" | "Story" | "Sub-task" | "Epic";
export type IssuePriority = "Low" | "Medium" | "High";
export type IssueStatus = string;

export type IssueLinkType = "blocks" | "is blocked by" | "relates to" | "duplicates";

export interface IIssueLink {
  type: IssueLinkType;
  issue: mongoose.Types.ObjectId;
}

export interface IIssueAttachment {
  name: string;
  url: string;
}

export interface IIssue extends Document {
  _id: mongoose.Types.ObjectId;
  key: string;
  keyNum: number;
  project: mongoose.Types.ObjectId;
  type: IssueType;
  title: string;
  description: string;
  status: IssueStatus;
  priority: IssuePriority;
  assignedTo?: mongoose.Types.ObjectId | null;
  assignedBy?: mongoose.Types.ObjectId | null;
  reporter?: mongoose.Types.ObjectId | null;
  assignedDate: Date;
  dueDate?: Date | null;
  comment: string;
  labels: string[];
  storyPoints?: number | null;
  sprint?: mongoose.Types.ObjectId | null;
  parent?: mongoose.Types.ObjectId | null;
  watchers: mongoose.Types.ObjectId[];
  links: IIssueLink[];
  attachments: IIssueAttachment[];
  completedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const IssueSchema = new Schema<IIssue>(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    keyNum: {
      type: Number,
      required: true,
    },
    project: {
      type: Schema.Types.ObjectId,
      ref: "Project",
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: ["Task", "Bug", "Story", "Sub-task", "Epic"],
      default: "Task",
    },
    title: {
      type: String,
      required: [true, "Title is required"],
      trim: true,
    },
    description: {
      type: String,
      default: "",
    },
    status: {
      type: String,
      default: "Pending",
      required: true,
      index: true,
    },
    priority: {
      type: String,
      enum: ["Low", "Medium", "High"],
      default: "Medium",
      required: true,
    },
    assignedTo: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    assignedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    reporter: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    assignedDate: {
      type: Date,
      default: Date.now,
      index: true,
    },
    dueDate: {
      type: Date,
      default: null,
      index: true,
    },
    comment: {
      type: String,
      default: "",
    },
    labels: {
      type: [String],
      default: [],
    },
    storyPoints: {
      type: Number,
      default: null,
      min: 0,
    },
    sprint: {
      type: Schema.Types.ObjectId,
      ref: "Sprint",
      default: null,
      index: true,
    },
    parent: {
      type: Schema.Types.ObjectId,
      ref: "Issue",
      default: null,
      index: true,
    },
    watchers: {
      type: [Schema.Types.ObjectId],
      ref: "User",
      default: [],
    },
    links: {
      type: [
        new Schema<IIssueLink>(
          {
            type: {
              type: String,
              enum: ["blocks", "is blocked by", "relates to", "duplicates"],
              required: true,
            },
            issue: { type: Schema.Types.ObjectId, ref: "Issue", required: true },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    attachments: {
      type: [
        new Schema<IIssueAttachment>(
          {
            name: { type: String, required: true, trim: true },
            url: { type: String, required: true, trim: true },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    completedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

IssueSchema.index({ project: 1, keyNum: 1 }, { unique: true });
IssueSchema.index({ project: 1, status: 1 });
IssueSchema.index({ project: 1, assignedTo: 1 });
IssueSchema.index({ title: "text", description: "text" });

export const Issue: Model<IIssue> =
  mongoose.models.Issue || mongoose.model<IIssue>("Issue", IssueSchema);
