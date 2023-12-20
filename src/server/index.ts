import { createService } from "./service.js";
import express from "express";
const service = await createService();
const host = express();
host.get("/", (_req, res) => res.redirect("/apps/audittrail-starter/"));
host.use("/apps/audittrail-starter", service.app);
const server = host.listen(Number(process.env.PORT ?? 4024), "0.0.0.0", () =>
  console.log("audittrail-starter listening"),
);
process.once("SIGTERM", () => {
  server.close();
  void service.dispose();
});
