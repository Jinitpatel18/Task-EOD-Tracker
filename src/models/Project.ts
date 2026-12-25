import mongoose, { Schema, Document, Model } from "mongoose";
import { DEFAULT_WORKFLOW } from "@/lib/types";

export type StatusCategory = "todo" | "active" | "done";
export type ProjectMemberRole = "ADMIN" | "MEMBER" | "VIEWER";

export interface IWorkflowStatus {
  name: string;
  category: StatusCategory;
}

export interface IProjectMember {
  user: mongoose.Types.ObjectId;
  role: ProjectMemberRole;
}

export interface IProject extends Document {
  _id: mongoose.Types.ObjectId;
  name: string;
  key: string;
  description: string;
  issueCounter: number;
  workflow: IWorkflowStatus[];
  members: IProjectMember[];
  lead?: mongoose.Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

export { DEFAULT_WORKFLOW };

const ProjectSchema = new Schema<IProject>(
  {
    name: {
      type: String,
      required: [true, "Project name is required"],
      trim: true,
    },
    key: {
      type: String,
      required: [true, "Project key is required"],
      uppercase: true,
      trim: true,
      unique: true,
      match: [/^[A-Z][A-Z0-9]{1,9}$/, "Key must be 2-10 uppercase letters or digits"],
    },
    description: {
      type: String,
      default: "",
    },
    issueCounter: {
      type: Number,
      default: 0,
      min: 0,
    },
    workflow: {
      type: [
        new Schema<IWorkflowStatus>(
          {
            name: { type: String, required: true, trim: true },
            category: {
              type: String,
              enum: ["todo", "active", "done"],
              required: true,
            },
          },
          { _id: false }
        ),
      ],
      default: () => DEFAULT_WORKFLOW.map((s) => ({ ...s })),
    },
    members: {
      type: [
        new Schema<IProjectMember>(
          {
            user: { type: Schema.Types.ObjectId, ref: "User", required: true },
            role: {
              type: String,
              enum: ["ADMIN", "MEMBER", "VIEWER"],
              default: "MEMBER",
            },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    lead: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true }
);

ProjectSchema.index({ "members.user": 1 });

export const Project: Model<IProject> =
  mongoose.models.Project || mongoose.model<IProject>("Project", ProjectSchema);
