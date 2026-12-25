import { Router } from "express";

import { getAnalytics, getDashboardCounts } from "../services/analytics_service.js";
import { requireAdmin, requireUser } from "../utils/auth.js";

const router = Router();

/** Counts for the dashboard. Doctors receive their own numbers, without revenue. */
router.get("/dashboard", requireUser, async (request, response) => {
  response.json(await getDashboardCounts(request.user));
});

/** All reports, each with the SQL or MongoDB query that produced it. */
router.get("/", requireAdmin, async (request, response) => {
  response.json(await getAnalytics());
});

export default router;
