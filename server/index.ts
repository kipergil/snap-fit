import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { createApp } from "./app.js";

/** Local development: the API plus the static index.html on one port. */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const app = createApp();
app.get("/", (_req, res) => {
  res.sendFile(path.join(root, "index.html"));
});
app.use(express.static(root, { index: false, dotfiles: "deny", extensions: ["html"] }));

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => {
  console.log(`SnapSteal running on http://localhost:${port}`);
});
