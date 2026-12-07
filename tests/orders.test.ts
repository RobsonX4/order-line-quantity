import request from "supertest";
import { expect, it } from "vitest";
import { createApp } from "../src/api/app";
import { createStore } from "../src/api/store";

it("returns an order by id", async () => {
  const res = await request(createApp()).get("/orders/SO-1001");
  expect(res.status).toBe(200);
  expect(res.body.totalCents).toBe(26000);
});

// PATCH /orders/:orderId/lines/:lineId (SPEC.md, Task 1)
// SO-1001 (draft): L1 packSize 6, 1500 cents, qty 12 | L2 packSize 10, 400 cents, qty 20
// SO-1002 (submitted): L1 packSize 4, 900 cents, qty 8

// A store where SO-1001/L1 is sold one by one, to test the 1 to 999 range without the pack rule.
function storeWithPackSizeOne() {
  const store = createStore();
  const order = store.get("SO-1001");
  if (order) {
    store.set(order.id, { ...order, lines: order.lines.map((l) => (l.id === "L1" ? { ...l, packSize: 1 } : l)) });
  }
  return store;
}

// Rule 1: the order or the line does not exist → 404 NOT_FOUND

it("returns 404 NOT_FOUND when the order does not exist", async () => {
  const res = await request(createApp()).patch("/orders/SO-9999/lines/L1").send({ quantity: 6 });
  expect(res.status).toBe(404);
  expect(res.body).toEqual({ error: "NOT_FOUND" });
});

it("returns 404 NOT_FOUND when the line does not exist in the order", async () => {
  const res = await request(createApp()).patch("/orders/SO-1001/lines/L9").send({ quantity: 6 });
  expect(res.status).toBe(404);
  expect(res.body).toEqual({ error: "NOT_FOUND" });
});

it("returns 404 NOT_FOUND before checking the order status", async () => {
  const res = await request(createApp()).patch("/orders/SO-1002/lines/L9").send({ quantity: 4 });
  expect(res.status).toBe(404);
  expect(res.body).toEqual({ error: "NOT_FOUND" });
});

it("returns 404 NOT_FOUND before checking the quantity", async () => {
  const res = await request(createApp()).patch("/orders/SO-9999/lines/L1").send({ quantity: "abc" });
  expect(res.status).toBe(404);
  expect(res.body).toEqual({ error: "NOT_FOUND" });
});

it("returns 404 NOT_FOUND when the order does not exist and the body is not valid JSON", async () => {
  const res = await request(createApp())
    .patch("/orders/SO-9999/lines/L1")
    .set("Content-Type", "application/json")
    .send('{"quantity": ');
  expect(res.status).toBe(404);
  expect(res.body).toEqual({ error: "NOT_FOUND" });
});

// Rule 2: the order status is not draft → 409 ORDER_NOT_EDITABLE

it("returns 409 ORDER_NOT_EDITABLE when the order is submitted", async () => {
  const res = await request(createApp()).patch("/orders/SO-1002/lines/L1").send({ quantity: 12 });
  expect(res.status).toBe(409);
  expect(res.body).toEqual({ error: "ORDER_NOT_EDITABLE" });
});

it("returns 409 ORDER_NOT_EDITABLE when the order is shipped", async () => {
  const store = createStore();
  const order = store.get("SO-1001");
  if (order) store.set(order.id, { ...order, status: "shipped" });

  const res = await request(createApp(store)).patch("/orders/SO-1001/lines/L1").send({ quantity: 18 });
  expect(res.status).toBe(409);
  expect(res.body).toEqual({ error: "ORDER_NOT_EDITABLE" });
});

it("returns 409 ORDER_NOT_EDITABLE before checking the quantity", async () => {
  const app = createApp();
  const invalid = await request(app).patch("/orders/SO-1002/lines/L1").send({ quantity: -1 });
  const notMultiple = await request(app).patch("/orders/SO-1002/lines/L1").send({ quantity: 5 });
  expect(invalid.body).toEqual({ error: "ORDER_NOT_EDITABLE" });
  expect(notMultiple.body).toEqual({ error: "ORDER_NOT_EDITABLE" });
});

it("returns 409 ORDER_NOT_EDITABLE when the order is submitted and the body is not valid JSON", async () => {
  const res = await request(createApp())
    .patch("/orders/SO-1002/lines/L1")
    .set("Content-Type", "application/json")
    .send('{"quantity": ');
  expect(res.status).toBe(409);
  expect(res.body).toEqual({ error: "ORDER_NOT_EDITABLE" });
});

// Rule 3: quantity missing, not a whole number, or outside 1 to 999 → 422 INVALID_QUANTITY

it("returns 422 INVALID_QUANTITY when quantity is missing from the body", async () => {
  const res = await request(createApp()).patch("/orders/SO-1001/lines/L1").send({});
  expect(res.status).toBe(422);
  expect(res.body).toEqual({ error: "INVALID_QUANTITY" });
});

it("returns 422 INVALID_QUANTITY when the request has no body", async () => {
  const res = await request(createApp()).patch("/orders/SO-1001/lines/L1");
  expect(res.status).toBe(422);
  expect(res.body).toEqual({ error: "INVALID_QUANTITY" });
});

it("returns 422 INVALID_QUANTITY when the body is not valid JSON", async () => {
  const res = await request(createApp())
    .patch("/orders/SO-1001/lines/L1")
    .set("Content-Type", "application/json")
    .send('{"quantity": ');
  expect(res.status).toBe(422);
  expect(res.body).toEqual({ error: "INVALID_QUANTITY" });
});

it("returns 422 INVALID_QUANTITY when the body is a bare number instead of an object", async () => {
  const res = await request(createApp())
    .patch("/orders/SO-1001/lines/L1")
    .set("Content-Type", "application/json")
    .send("12");
  expect(res.status).toBe(422);
  expect(res.body).toEqual({ error: "INVALID_QUANTITY" });
});

it("returns 422 INVALID_QUANTITY when quantity is a numeric string like \"12\"", async () => {
  const res = await request(createApp()).patch("/orders/SO-1001/lines/L1").send({ quantity: "12" });
  expect(res.status).toBe(422);
  expect(res.body).toEqual({ error: "INVALID_QUANTITY" });
});

it("returns 422 INVALID_QUANTITY when quantity is not a number", async () => {
  const app = createApp();
  for (const quantity of ["", null, true, [12], { value: 12 }]) {
    const res = await request(app).patch("/orders/SO-1001/lines/L1").send({ quantity });
    expect(res.status, `quantity: ${JSON.stringify(quantity)}`).toBe(422);
    expect(res.body).toEqual({ error: "INVALID_QUANTITY" });
  }
});

it("returns 422 INVALID_QUANTITY when quantity is not a whole number", async () => {
  const res = await request(createApp()).patch("/orders/SO-1001/lines/L1").send({ quantity: 12.5 });
  expect(res.status).toBe(422);
  expect(res.body).toEqual({ error: "INVALID_QUANTITY" });
});

it("returns 422 INVALID_QUANTITY when quantity is below 1", async () => {
  const app = createApp(storeWithPackSizeOne());
  for (const quantity of [0, -1, -6]) {
    const res = await request(app).patch("/orders/SO-1001/lines/L1").send({ quantity });
    expect(res.status, `quantity: ${quantity}`).toBe(422);
    expect(res.body).toEqual({ error: "INVALID_QUANTITY" });
  }
});

it("returns 422 INVALID_QUANTITY when quantity is above 999", async () => {
  const app = createApp(storeWithPackSizeOne());
  for (const quantity of [1000, 1_000_000]) {
    const res = await request(app).patch("/orders/SO-1001/lines/L1").send({ quantity });
    expect(res.status, `quantity: ${quantity}`).toBe(422);
    expect(res.body).toEqual({ error: "INVALID_QUANTITY" });
  }
});

it("accepts the range limits 1 and 999", async () => {
  const app = createApp(storeWithPackSizeOne());
  const min = await request(app).patch("/orders/SO-1001/lines/L1").send({ quantity: 1 });
  const max = await request(app).patch("/orders/SO-1001/lines/L1").send({ quantity: 999 });
  expect(min.status).toBe(200);
  expect(max.status).toBe(200);
});

it("returns INVALID_QUANTITY before NOT_PACK_MULTIPLE", async () => {
  // 1000 is a multiple of L2's pack size (10) but is above 999; 12.5 is neither.
  const app = createApp();
  const outOfRange = await request(app).patch("/orders/SO-1001/lines/L2").send({ quantity: 1000 });
  const decimal = await request(app).patch("/orders/SO-1001/lines/L1").send({ quantity: 12.5 });
  expect(outOfRange.body).toEqual({ error: "INVALID_QUANTITY" });
  expect(decimal.body).toEqual({ error: "INVALID_QUANTITY" });
});

// Rule 4: quantity is not a multiple of the line's packSize → 422 NOT_PACK_MULTIPLE

it("returns 422 NOT_PACK_MULTIPLE when quantity is not a multiple of the pack size", async () => {
  const app = createApp();
  for (const quantity of [1, 5, 7, 13, 999]) {
    const res = await request(app).patch("/orders/SO-1001/lines/L1").send({ quantity });
    expect(res.status, `quantity: ${quantity}`).toBe(422);
    expect(res.body).toEqual({ error: "NOT_PACK_MULTIPLE" });
  }
});

it("uses the pack size of the line being changed, not of another line", async () => {
  const app = createApp();
  // 12 is a multiple of 6 (L1) but not of 10 (L2).
  const l1 = await request(app).patch("/orders/SO-1001/lines/L1").send({ quantity: 12 });
  const l2 = await request(app).patch("/orders/SO-1001/lines/L2").send({ quantity: 12 });
  expect(l1.status).toBe(200);
  expect(l2.status).toBe(422);
  expect(l2.body).toEqual({ error: "NOT_PACK_MULTIPLE" });
});

it("accepts the smallest and largest pack multiples within the range", async () => {
  const app = createApp();
  expect((await request(app).patch("/orders/SO-1001/lines/L1").send({ quantity: 6 })).status).toBe(200);
  expect((await request(app).patch("/orders/SO-1001/lines/L1").send({ quantity: 996 })).status).toBe(200);
  expect((await request(app).patch("/orders/SO-1001/lines/L2").send({ quantity: 10 })).status).toBe(200);
  expect((await request(app).patch("/orders/SO-1001/lines/L2").send({ quantity: 990 })).status).toBe(200);
});

// Rule 5: everything is valid → 200 with the whole updated order

it("returns 200 with the line's new quantity", async () => {
  const res = await request(createApp()).patch("/orders/SO-1001/lines/L1").send({ quantity: 18 });
  expect(res.status).toBe(200);
  expect(res.body.lines[0].quantity).toBe(18);
});

it("recalculates totalCents for the whole order", async () => {
  const res = await request(createApp()).patch("/orders/SO-1001/lines/L1").send({ quantity: 18 });
  expect(res.body.totalCents).toBe(18 * 1500 + 20 * 400);
});

it("returns the whole order, with the other line and the order fields unchanged", async () => {
  const res = await request(createApp()).patch("/orders/SO-1001/lines/L2").send({ quantity: 30 });
  expect(res.status).toBe(200);
  expect(res.body).toEqual({
    id: "SO-1001",
    customer: "Northside Sports (wholesale)",
    status: "draft",
    lines: [
      { id: "L1", sku: "BALL-5", description: "Training ball, size 5", packSize: 6, unitPriceCents: 1500, quantity: 12 },
      { id: "L2", sku: "SOCK-M", description: "Running socks, M", packSize: 10, unitPriceCents: 400, quantity: 30 },
    ],
    totalCents: 12 * 1500 + 30 * 400,
  });
});

it("accepts the quantity the line already has", async () => {
  const res = await request(createApp()).patch("/orders/SO-1001/lines/L1").send({ quantity: 12 });
  expect(res.status).toBe(200);
  expect(res.body.totalCents).toBe(26000);
});

it("saves the change so a later GET returns it", async () => {
  const app = createApp();
  await request(app).patch("/orders/SO-1001/lines/L1").send({ quantity: 6 });
  const res = await request(app).get("/orders/SO-1001");
  expect(res.body.lines[0].quantity).toBe(6);
  expect(res.body.totalCents).toBe(6 * 1500 + 20 * 400);
});

it("keeps the total right after changing both lines", async () => {
  const app = createApp();
  await request(app).patch("/orders/SO-1001/lines/L1").send({ quantity: 24 });
  const res = await request(app).patch("/orders/SO-1001/lines/L2").send({ quantity: 10 });
  expect(res.body.totalCents).toBe(24 * 1500 + 10 * 400);
});

it("only changes the quantity: other fields in the body are ignored", async () => {
  const res = await request(createApp())
    .patch("/orders/SO-1001/lines/L1")
    .send({ quantity: 6, unitPriceCents: 1, packSize: 1, totalCents: 0, status: "shipped" });
  expect(res.status).toBe(200);
  expect(res.body.status).toBe("draft");
  expect(res.body.lines[0].unitPriceCents).toBe(1500);
  expect(res.body.lines[0].packSize).toBe(6);
  expect(res.body.totalCents).toBe(6 * 1500 + 20 * 400);
});

it("does not change other orders", async () => {
  const app = createApp();
  await request(app).patch("/orders/SO-1001/lines/L1").send({ quantity: 6 });
  const other = await request(app).get("/orders/SO-1002");
  expect(other.body.lines[0].quantity).toBe(8);
  expect(other.body.totalCents).toBe(8 * 900);
});

// Acceptance: a rejected request changes nothing

it("changes nothing when a request is rejected, for every kind of error", async () => {
  const store = createStore();
  const app = createApp(store);
  const before = structuredClone([...store.entries()]);

  await request(app).patch("/orders/SO-1001/lines/L9").send({ quantity: 6 }); // NOT_FOUND
  await request(app).patch("/orders/SO-1002/lines/L1").send({ quantity: 12 }); // ORDER_NOT_EDITABLE
  await request(app).patch("/orders/SO-1001/lines/L1").send({ quantity: "18" }); // INVALID_QUANTITY
  await request(app).patch("/orders/SO-1001/lines/L1").send({ quantity: 7 }); // NOT_PACK_MULTIPLE

  expect([...store.entries()]).toEqual(before);
});

it("keeps the last valid change when a later request is rejected", async () => {
  const app = createApp();
  await request(app).patch("/orders/SO-1001/lines/L1").send({ quantity: 24 });
  await request(app).patch("/orders/SO-1001/lines/L1").send({ quantity: 25 });

  const res = await request(app).get("/orders/SO-1001");
  expect(res.body.lines[0].quantity).toBe(24);
  expect(res.body.totalCents).toBe(24 * 1500 + 20 * 400);
});
