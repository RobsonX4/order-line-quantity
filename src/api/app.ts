import express, { type ErrorRequestHandler } from "express";
import type { ErrorCode, Order } from "./types";
import { createStore } from "./store";

const MIN_QUANTITY = 1;
const MAX_QUANTITY = 999;

// Returns the quantity when the body holds a valid one, otherwise undefined.
// Only real JSON numbers count: a string like "12" is not valid.
function readQuantity(body: unknown): number | undefined {
  if (typeof body !== "object" || body === null || !("quantity" in body)) return undefined;
  const { quantity } = body;
  if (typeof quantity !== "number" || !Number.isInteger(quantity)) return undefined;
  if (quantity < MIN_QUANTITY || quantity > MAX_QUANTITY) return undefined;
  return quantity;
}

// True when express.json() could not parse the body (broken JSON, or a bare value like 12).
function isJsonParseError(err: unknown): boolean {
  return typeof err === "object" && err !== null && "type" in err && err.type === "entity.parse.failed";
}

// A body that is not valid JSON counts as an empty body, so the routes still run
// their checks in the spec's order (404, then 409, then 422). Other errors pass on.
const treatBrokenJsonAsEmpty: ErrorRequestHandler = (err: unknown, req, _res, next) => {
  if (!isJsonParseError(err)) return next(err);
  req.body = undefined;
  next();
};

export function createApp(store: Map<string, Order> = createStore()) {
  const app = express();
  app.use(express.json());
  app.use(treatBrokenJsonAsEmpty);

  app.get("/orders/:orderId", (req, res) => {
    const order = store.get(req.params.orderId);
    if (!order) {
      res.status(404).json({ error: "NOT_FOUND" });
      return;
    }
    res.json(order);
  });

  app.patch("/orders/:orderId/lines/:lineId", (req, res) => {
    const fail = (status: number, error: ErrorCode) => {
      res.status(status).json({ error });
    };

    // 1. The order and the line must exist.
    const order = store.get(req.params.orderId);
    const line = order?.lines.find((l) => l.id === req.params.lineId);
    if (!order || !line) return fail(404, "NOT_FOUND");

    // 2. Only draft orders can be changed.
    if (order.status !== "draft") return fail(409, "ORDER_NOT_EDITABLE");

    // 3. A whole number from 1 to 999.
    const quantity = readQuantity(req.body);
    if (quantity === undefined) return fail(422, "INVALID_QUANTITY");

    // 4. A whole number of packs.
    if (quantity % line.packSize !== 0) return fail(422, "NOT_PACK_MULTIPLE");

    // 5. Build a new order and store it only now, so a rejected request never changes anything.
    const lines = order.lines.map((l) => (l.id === line.id ? { ...l, quantity } : l));
    const updated: Order = {
      ...order,
      lines,
      totalCents: lines.reduce((sum, l) => sum + l.quantity * l.unitPriceCents, 0),
    };
    store.set(order.id, updated);
    res.json(updated);
  });

  return app;
}
