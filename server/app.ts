import express, { type Express } from "express";
import { setupAuth } from "./clerkAuth.js";
import { errorHandler } from "./lib/http.js";
import { router } from "./routes.js";
import { handleClerkWebhook } from "./webhooks/clerk.js";
import { handleStripeWebhook } from "./webhooks/stripe.js";

/**
 * The whole API as one Express app, served by a single Vercel function
 * (api/index.ts) in production and by server/index.ts locally — the same
 * layout as pintogather.
 */
export function createApp(): Express {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", true);

  // Webhooks verify signatures over the raw body, so they come before express.json().
  app.post("/api/webhooks/stripe", express.raw({ type: "application/json" }), handleStripeWebhook);
  app.post("/api/webhooks/clerk", express.raw({ type: "application/json" }), handleClerkWebhook);

  app.use(express.json({ limit: "6mb" }));
  setupAuth(app);

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });
  app.use("/api", router);
  app.use("/api", (_req, res) => {
    res.status(404).json({ message: "Not found" });
  });
  app.use(errorHandler);
  return app;
}
