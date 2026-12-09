import "dotenv/config";
import express from "express";
import cors from "cors";
import { authRouter } from "./modules/auth/router.js";
import { groupsRouter } from "./modules/groups/router.js";
import { contributionsRouter } from "./modules/contributions/router.js";
import { ledgerRouter } from "./modules/ledger/router.js";
import { dashboardRouter } from "./modules/dashboard/router.js";
import { reportsRouter } from "./modules/reports/router.js";
import { approvalsRouter } from "./modules/approvals/router.js";
import { pushRouter } from "./modules/push/router.js";
import { errorHandler } from "./middleware/error.js";
import { idempotency } from "./middleware/idempotency.js";
import { startScheduler } from "./lib/scheduler.js";

const app = express();
const port = Number(process.env.PORT || 4000);
const webOrigin = process.env.WEB_ORIGIN || "http://localhost:5173";

app.use(cors({ origin: webOrigin, credentials: true }));
app.use(express.json());
app.use(idempotency);

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, service: "jumuika-api", time: new Date().toISOString() });
});

app.use("/api/auth", authRouter);
app.use("/api/groups", groupsRouter);
app.use("/api/groups", contributionsRouter);
app.use("/api/groups", ledgerRouter);
app.use("/api/groups", dashboardRouter);
app.use("/api/groups", reportsRouter);
app.use("/api/groups", approvalsRouter);
app.use("/api/push", pushRouter);

app.use(errorHandler);

app.listen(port, () => {
  console.log(`Jumuika API running on http://localhost:${port}`);
  startScheduler();
});
