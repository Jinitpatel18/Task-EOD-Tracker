import mongoose from "mongoose";
import bcrypt from "bcryptjs";

if (typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile();
  } catch {
    // ignore missing .env
  }
}

const MONGODB_URI =
  process.env.DATABASE_URL ||
  process.env.MONGODB_URI ||
  "mongodb://127.0.0.1:27017/task_tracker_db";

const UserSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ["ADMIN", "EMPLOYEE"], default: "EMPLOYEE" },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

const ProjectSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    key: { type: String, required: true, unique: true, uppercase: true },
    description: { type: String, default: "" },
    issueCounter: { type: Number, default: 0 },
    workflow: {
      type: [new mongoose.Schema({ name: String, category: String }, { _id: false })],
      default: [
        { name: "Pending", category: "todo" },
        { name: "In Progress", category: "active" },
        { name: "In Review", category: "active" },
        { name: "Blocked", category: "active" },
        { name: "Completed", category: "done" },
      ],
    },
    members: {
      type: [new mongoose.Schema({ user: mongoose.Schema.Types.ObjectId, role: String }, { _id: false })],
      default: [],
    },
    lead: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

const IssueSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    keyNum: { type: Number, required: true },
    project: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
    type: { type: String, default: "Task" },
    title: { type: String, required: true },
    description: { type: String, default: "" },
    status: { type: String, default: "Pending" },
    priority: { type: String, default: "Medium" },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    reporter: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    assignedDate: { type: Date, default: Date.now },
    dueDate: { type: Date, default: null },
    comment: { type: String, default: "" },
    labels: { type: [String], default: [] },
    storyPoints: { type: Number, default: null },
    sprint: { type: mongoose.Schema.Types.ObjectId, ref: "Sprint", default: null },
    parent: { type: mongoose.Schema.Types.ObjectId, ref: "Issue", default: null },
    watchers: { type: [mongoose.Schema.Types.ObjectId], ref: "User", default: [] },
    links: { type: [new mongoose.Schema({ type: String, issue: mongoose.Schema.Types.ObjectId }, { _id: false })], default: [] },
    attachments: { type: [new mongoose.Schema({ name: String, url: String }, { _id: false })], default: [] },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

const SprintSchema = new mongoose.Schema(
  {
    project: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
    name: { type: String, required: true },
    goal: { type: String, default: "" },
    status: { type: String, default: "planned" },
    startDate: { type: Date, default: null },
    endDate: { type: Date, default: null },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

const CommentSchema = new mongoose.Schema(
  {
    issue: { type: mongoose.Schema.Types.ObjectId, ref: "Issue", required: true },
    author: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    body: { type: String, required: true },
    mentions: { type: [mongoose.Schema.Types.ObjectId], ref: "User", default: [] },
  },
  { timestamps: true }
);

const ActivitySchema = new mongoose.Schema(
  {
    project: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
    issue: { type: mongoose.Schema.Types.ObjectId, ref: "Issue", required: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    action: { type: String, required: true },
    field: { type: String, default: "" },
    from: { type: String, default: "" },
    to: { type: String, default: "" },
    message: { type: String, required: true },
    meta: { type: Object, default: {} },
  },
  { timestamps: true }
);

const EodReportSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    reportDate: { type: String, required: true },
    summary: { type: String, default: "" },
    submittedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);
EodReportSchema.index({ employee: 1, reportDate: 1 }, { unique: true });

const EodReportItemSchema = new mongoose.Schema(
  {
    eodReport: { type: mongoose.Schema.Types.ObjectId, ref: "EodReport", required: true },
    task: { type: mongoose.Schema.Types.ObjectId, ref: "Issue", required: true },
    workDone: { type: String, required: true },
    status: { type: String, required: true },
    hoursSpent: { type: Number, required: true, default: 1 },
    blockers: { type: String, default: "" },
  },
  { timestamps: true }
);

const User = mongoose.models.User || mongoose.model("User", UserSchema);
const Project = mongoose.models.Project || mongoose.model("Project", ProjectSchema);
const Issue = mongoose.models.Issue || mongoose.model("Issue", IssueSchema);
const Sprint = mongoose.models.Sprint || mongoose.model("Sprint", SprintSchema);
const Comment = mongoose.models.Comment || mongoose.model("Comment", CommentSchema);
const Activity = mongoose.models.Activity || mongoose.model("Activity", ActivitySchema);
const EodReport = mongoose.models.EodReport || mongoose.model("EodReport", EodReportSchema);
const EodReportItem = mongoose.models.EodReportItem || mongoose.model("EodReportItem", EodReportItemSchema);

const day = 24 * 60 * 60 * 1000;
const shift = (days) => new Date(Date.now() + days * day);
const dateOnly = (date) => date.toISOString().split("T")[0];

async function seed() {
  console.log("🌱 Connecting to MongoDB at:", MONGODB_URI);
  try {
    await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
    console.log("✅ Connected to MongoDB");
  } catch (err) {
    console.error("❌ Failed to connect to MongoDB:", err.message);
    console.log("💡 Start MongoDB locally or set MONGODB_URI in .env");
    process.exit(1);
  }

  try {
    console.log("🧹 Cleaning existing data…");
    await Promise.all([
      User.deleteMany({}),
      Project.deleteMany({}),
      Issue.deleteMany({}),
      Sprint.deleteMany({}),
      Comment.deleteMany({}),
      Activity.deleteMany({}),
      EodReport.deleteMany({}),
      EodReportItem.deleteMany({}),
    ]);

    console.log("👤 Creating accounts…");
    const adminHash = await bcrypt.hash("Admin@123", 10);
    const employeeHash = await bcrypt.hash("Employee@123", 10);

    const admin = await User.create({
      name: "Admin User",
      email: "admin@company.com",
      passwordHash: adminHash,
      role: "ADMIN",
    });
    const john = await User.create({ name: "John Doe", email: "john@company.com", passwordHash: employeeHash });
    const sarah = await User.create({ name: "Sarah Connor", email: "sarah@company.com", passwordHash: employeeHash });
    const mike = await User.create({ name: "Mike Ross", email: "mike@company.com", passwordHash: employeeHash });

    console.log("📁 Creating projects…");
    const shop = await Project.create({
      name: "Storefront",
      key: "SHOP",
      description: "Customer-facing e-commerce experience: catalogue, cart and checkout.",
      lead: admin._id,
      members: [
        { user: admin._id, role: "ADMIN" },
        { user: john._id, role: "MEMBER" },
        { user: sarah._id, role: "MEMBER" },
        { user: mike._id, role: "MEMBER" },
      ],
    });

    const platform = await Project.create({
      name: "Platform",
      key: "PLAT",
      description: "Internal platform: auth, CI/CD, observability and developer tooling.",
      lead: sarah._id,
      members: [
        { user: admin._id, role: "ADMIN" },
        { user: sarah._id, role: "ADMIN" },
        { user: john._id, role: "MEMBER" },
        { user: mike._id, role: "VIEWER" },
      ],
    });

    console.log("🏃 Creating sprints…");
    const shopSprint1 = await Sprint.create({
      project: shop._id,
      name: "Storefront Sprint 1",
      goal: "Ship the new checkout flow.",
      status: "completed",
      startDate: shift(-28),
      endDate: shift(-15),
      completedAt: shift(-15),
    });

    const shopSprint2 = await Sprint.create({
      project: shop._id,
      name: "Storefront Sprint 2",
      goal: "Reduce cart abandonment and add saved payment methods.",
      status: "active",
      startDate: shift(-5),
      endDate: shift(9),
    });

    const platformSprint1 = await Sprint.create({
      project: platform._id,
      name: "Platform Sprint 1",
      goal: "Unblock deploys and cut CI time.",
      status: "planned",
      startDate: shift(2),
      endDate: shift(16),
    });

    const counters = new Map([
      [String(shop._id), 0],
      [String(platform._id), 0],
    ]);

    const issues = [];
    const createIssue = async (project, data) => {
      const next = (counters.get(String(project._id)) || 0) + 1;
      counters.set(String(project._id), next);
      const issue = await Issue.create({
        key: `${project.key}-${next}`,
        keyNum: next,
        project: project._id,
        type: data.type || "Task",
        title: data.title,
        description: data.description || "",
        status: data.status || "Pending",
        priority: data.priority || "Medium",
        assignedTo: data.assignee || null,
        assignedBy: data.reporter || admin._id,
        reporter: data.reporter || admin._id,
        assignedDate: data.assignedDate || shift(-6),
        dueDate: data.dueDate || null,
        labels: data.labels || [],
        storyPoints: data.storyPoints ?? null,
        sprint: data.sprint || null,
        watchers: data.watchers || [admin._id],
        completedAt: data.status === "Completed" ? data.completedAt || shift(-1) : null,
        links: data.links || [],
        attachments: data.attachments || [],
      });
      issues.push(issue);
      await Activity.create({
        project: project._id,
        issue: issue._id,
        actor: data.reporter || admin._id,
        action: "created",
        message: `created ${issue.key}`,
        meta: { title: issue.title },
      });
      return issue;
    };

    console.log("🧾 Creating issues…");
    const shopItems = [
      {
        key: "login",
        title: "Redesign checkout with saved payment methods",
        description:
          "Add **saved cards** to checkout and let returning customers pay in one click.\n\n- Card vault via Stripe\n- Feature flag `checkout_saved_cards`\n- Fallback to the classic form",
        type: "Story",
        status: "In Progress",
        priority: "High",
        assignee: john._id,
        sprint: shopSprint2._id,
        storyPoints: 8,
        labels: ["checkout", "frontend"],
        dueDate: shift(4),
      },
      {
        key: "cart",
        title: "Cart abandons tracked in analytics",
        description: "Fire `cart_abandoned` events with cart value and step number.",
        type: "Task",
        status: "In Review",
        priority: "Medium",
        assignee: sarah._id,
        sprint: shopSprint2._id,
        storyPoints: 3,
        labels: ["analytics"],
        dueDate: shift(2),
      },
      {
        key: "coupon",
        title: "Coupon codes fail on Safari 17",
        description: "Applying a percentage coupon throws a TypeError in Safari 17.2 only.",
        type: "Bug",
        status: "Blocked",
        priority: "High",
        assignee: mike._id,
        sprint: shopSprint2._id,
        storyPoints: 2,
        labels: ["bug", "safari"],
        dueDate: shift(-1),
      },
      {
        key: "search",
        title: "Product search typo tolerance",
        description: "“sneekers” should match “sneakers”. Evaluate Meilisearch fuzzy search.",
        type: "Story",
        status: "Pending",
        priority: "Medium",
        assignee: null,
        sprint: shopSprint2._id,
        storyPoints: 5,
        labels: ["search"],
        dueDate: shift(8),
      },
      {
        key: "wishlist",
        title: "Wishlist page performance",
        description: "Wishlist with 100+ items takes 4s to render. Add pagination + image lazy loading.",
        type: "Task",
        status: "Completed",
        priority: "Medium",
        assignee: john._id,
        sprint: shopSprint2._id,
        storyPoints: 3,
        labels: ["performance"],
        completedAt: shift(-2),
      },
      {
        key: "emails",
        title: "Order confirmation email template",
        description: "Rebuild the confirmation email with the new brand tokens.",
        type: "Task",
        status: "Completed",
        priority: "Low",
        assignee: sarah._id,
        sprint: shopSprint1._id,
        storyPoints: 2,
        completedAt: shift(-18),
      },
      {
        key: "payment",
        title: "One-click checkout for returning customers",
        description: "Store a payment method token and skip the card form next time.",
        type: "Story",
        status: "Completed",
        priority: "High",
        assignee: john._id,
        sprint: shopSprint1._id,
        storyPoints: 8,
        completedAt: shift(-17),
      },
      {
        key: "seo",
        title: "Product page structured data",
        description: "Add JSON-LD product schema for richer search results.",
        type: "Task",
        status: "Completed",
        priority: "Medium",
        assignee: mike._id,
        sprint: shopSprint1._id,
        storyPoints: 3,
        completedAt: shift(-20),
      },
      {
        key: "inventory",
        title: "Low-stock alert emails",
        description: "Notify merchandising when stock drops below the reorder point.",
        type: "Task",
        status: "Pending",
        priority: "Low",
        assignee: null,
        sprint: null,
        storyPoints: 2,
        labels: ["backlog"],
        dueDate: shift(21),
      },
      {
        key: "gift",
        title: "Gift cards at checkout",
        description: "Allow paying with gift card balance alongside a card.",
        type: "Story",
        status: "Pending",
        priority: "Medium",
        assignee: sarah._id,
        sprint: null,
        storyPoints: 5,
        labels: ["backlog", "payments"],
      },
    ];

    for (const item of shopItems) {
      await createIssue(shop, {
        ...item,
        assignedDate: item.completedAt || shift(-6),
      });
    }

    const platformItems = [
      {
        title: "CI pipeline runs tests in parallel",
        description: "Split jest suites into 4 shards to cut CI from 18m to under 8m.",
        type: "Story",
        status: "In Progress",
        priority: "High",
        assignee: sarah._id,
        sprint: platformSprint1._id,
        storyPoints: 8,
        labels: ["ci", "dx"],
        dueDate: shift(10),
      },
      {
        title: "Structured request logging",
        description: "Add request id, user id and latency to every API log line.",
        type: "Task",
        status: "Pending",
        priority: "Medium",
        assignee: john._id,
        sprint: platformSprint1._id,
        storyPoints: 3,
        labels: ["observability"],
        dueDate: shift(12),
      },
      {
        title: "Flaky integration tests in auth-suite",
        description: "`auth-suite` fails ~1 in 5 runs on the refresh-token test.",
        type: "Bug",
        status: "Pending",
        priority: "High",
        assignee: mike._id,
        sprint: platformSprint1._id,
        storyPoints: 2,
        labels: ["flaky", "tests"],
        dueDate: shift(6),
      },
      {
        title: "Self-serve staging environments",
        description: "One command to spin up a staging environment per branch.",
        type: "Epic",
        status: "Pending",
        priority: "Medium",
        assignee: null,
        sprint: null,
        storyPoints: null,
        labels: ["epic", "dx"],
      },
      {
        title: "Rotate expired service account keys",
        description: "Two service accounts still use keys older than 12 months.",
        type: "Task",
        status: "Completed",
        priority: "High",
        assignee: sarah._id,
        sprint: platformSprint1._id,
        storyPoints: 1,
        labels: ["security"],
        completedAt: shift(-3),
      },
    ];

    for (const item of platformItems) {
      await createIssue(platform, { ...item, assignedDate: item.completedAt || shift(-4) });
    }

    console.log("💬 Adding comments…");
    const checkout = issues.find((i) => i.key === "SHOP-1");
    const safariBug = issues.find((i) => i.key === "SHOP-3");
    const ciStory = issues.find((i) => i.key === "PLAT-1");

    if (checkout) {
      await Comment.create({
        issue: checkout._id,
        author: admin._id,
        body: "Please keep the classic card form behind a flag until we see **two weeks** of clean payments.",
        mentions: [john._id],
      });
      await Comment.create({
        issue: checkout._id,
        author: john._id,
        body: "Flag is wired up. Vault work is done, I am on the one-click UI now.",
      });
      await Activity.create({
        project: shop._id,
        issue: checkout._id,
        actor: john._id,
        action: "status_changed",
        field: "status",
        from: "Pending",
        to: "In Progress",
        message: "moved this issue from Pending to In Progress",
      });
    }

    if (safariBug) {
      await Comment.create({
        issue: safariBug._id,
        author: mike._id,
        body: "Reproduced on 17.2 only — looks like a `structuredClone` polyfill issue.",
        mentions: [],
      });
      await Activity.create({
        project: shop._id,
        issue: safariBug._id,
        actor: mike._id,
        action: "status_changed",
        field: "status",
        from: "In Progress",
        to: "Blocked",
        message: "moved this issue from In Progress to Blocked",
      });
    }

    if (ciStory) {
      await Comment.create({
        issue: ciStory._id,
        author: sarah._id,
        body: "Shard 1 and 2 are green, shard 3 still has the flaky auth test. Related: PLAT-3",
        mentions: [mike._id],
      });
    }

    console.log("📝 Linking issues…");
    if (checkout && safariBug) {
      await Issue.updateOne(
        { _id: checkout._id },
        { $set: { links: [{ type: "relates to", issue: safariBug._id }] } }
      );
      await Issue.updateOne(
        { _id: safariBug._id },
        { $set: { links: [{ type: "relates to", issue: checkout._id }] } }
      );
    }

    await Project.updateOne({ _id: shop._id }, { $set: { issueCounter: counters.get(String(shop._id)) } });
    await Project.updateOne({ _id: platform._id }, { $set: { issueCounter: counters.get(String(platform._id)) } });

    console.log("🕔 Seeding an EOD report…");
    const yesterday = shift(-1);
    const eod = await EodReport.create({
      employee: john._id,
      reportDate: dateOnly(yesterday),
      summary: "Checkout vault done, one-click UI started.",
      submittedAt: yesterday,
    });

    if (checkout) {
      await EodReportItem.create({
        eodReport: eod._id,
        task: checkout._id,
        workDone: "Completed card vault integration and started the one-click UI.",
        status: "In Progress",
        hoursSpent: 5,
        blockers: "Waiting on design for the saved-cards empty state.",
      });
    }
    const wishlist = issues.find((i) => i.key === "SHOP-5");
    if (wishlist) {
      await EodReportItem.create({
        eodReport: eod._id,
        task: wishlist._id,
        workDone: "Added pagination and lazy-loaded images; page now renders in 600ms.",
        status: "Completed",
        hoursSpent: 3,
        blockers: "",
      });
    }

    console.log("\n✅ Seed complete");
    console.log("   Admin    : admin@company.com / Admin@123");
    console.log("   Employees: john@company.com, sarah@company.com, mike@company.com / Employee@123");
    console.log("   Projects : SHOP (Storefront), PLAT (Platform)");
    console.log("   Sprints  : Storefront Sprint 2 is active, Platform Sprint 1 is planned");
    console.log("\n🎉 Database seeded successfully!");
  } catch (err) {
    console.error("❌ Error while seeding database:", err);
  } finally {
    await mongoose.disconnect();
    console.log("🔌 Closed MongoDB connection.");
  }
}

seed();
