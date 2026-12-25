/**
 * Migrates legacy `tasks` documents into the new `issues` collection.
 *
 * - Preserves _id so EodReportItem.task references keep working
 * - Creates a "GEN" project (if no project exists) and assigns every legacy task to it
 * - Generates sequential issue keys (GEN-1, GEN-2, …) and backfills new fields
 *
 * Safe to re-run: documents that already have a key are skipped.
 * Usage: npm run migrate:issues
 */
import mongoose from "mongoose";

if (typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile();
  } catch {
    // ignore
  }
}

const MONGODB_URI =
  process.env.DATABASE_URL ||
  process.env.MONGODB_URI ||
  "mongodb://127.0.0.1:27017/task_tracker_db";

const DEFAULT_WORKFLOW = [
  { name: "Pending", category: "todo" },
  { name: "In Progress", category: "active" },
  { name: "In Review", category: "active" },
  { name: "Blocked", category: "active" },
  { name: "Completed", category: "done" },
];

async function migrate() {
  console.log("🔗 Connecting to", MONGODB_URI);
  await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 10000 });

  const db = mongoose.connection.db;
  const tasksCollection = db.collection("tasks");
  const issuesCollection = db.collection("issues");
  const projectsCollection = db.collection("projects");

  const taskCount = await tasksCollection.countDocuments();
  console.log(`📦 Found ${taskCount} legacy task(s)`);

  if (taskCount === 0) {
    console.log("Nothing to migrate.");
    await mongoose.disconnect();
    return;
  }

  let project = await projectsCollection.findOne({ key: "GEN" });
  if (!project) {
    const employees = await db.collection("users").find({ role: "EMPLOYEE" }).toArray();
    const admins = await db.collection("users").find({ role: "ADMIN" }).toArray();
    const result = await projectsCollection.insertOne({
      name: "General",
      key: "GEN",
      description: "Migrated legacy tasks",
      issueCounter: 0,
      workflow: DEFAULT_WORKFLOW,
      members: [
        ...admins.map((u) => ({ user: u._id, role: "ADMIN" })),
        ...employees.map((u) => ({ user: u._id, role: "MEMBER" })),
      ],
      lead: admins[0]?._id || null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    project = await projectsCollection.findOne({ _id: result.insertedId });
    console.log("🆕 Created project GEN (General)");
  }

  const legacyTasks = await tasksCollection
    .find({ $or: [{ key: { $exists: false } }, { key: null }] })
    .sort({ createdAt: 1 })
    .toArray();

  let counter = project.issueCounter || 0;

  for (const task of legacyTasks) {
    counter += 1;
    const completed = task.status === "Completed";
    const migrated = {
      _id: task._id,
      key: `GEN-${counter}`,
      keyNum: counter,
      project: project._id,
      type: "Task",
      title: task.title,
      description: task.description || "",
      status: task.status || "Pending",
      priority: task.priority || "Medium",
      assignedTo: task.assignedTo || null,
      assignedBy: task.assignedBy || null,
      reporter: task.assignedBy || null,
      assignedDate: task.assignedDate || task.createdAt || new Date(),
      dueDate: task.dueDate || null,
      comment: task.comment || "",
      labels: [],
      storyPoints: task.storyPoints ?? null,
      sprint: null,
      parent: null,
      watchers: [],
      links: [],
      attachments: [],
      completedAt: completed ? task.updatedAt || new Date() : null,
      createdAt: task.createdAt || new Date(),
      updatedAt: task.updatedAt || new Date(),
    };

    await issuesCollection.replaceOne({ _id: task._id }, migrated, { upsert: true });
  }

  await projectsCollection.updateOne(
    { _id: project._id },
    { $set: { issueCounter: counter, updatedAt: new Date() } }
  );

  await tasksCollection.drop();
  console.log(`✅ Migrated ${legacyTasks.length} task(s) into "issues" as GEN-* keys`);
  console.log('🗑️  Dropped the legacy "tasks" collection');

  await mongoose.disconnect();
}

migrate().catch(async (error) => {
  console.error("❌ Migration failed:", error);
  await mongoose.disconnect();
  process.exit(1);
});
