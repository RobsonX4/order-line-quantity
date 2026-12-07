// @vitest-environment jsdom
// End-to-end: the real QuantityEditor screen talking to the real Express API.
// onSave sends PATCH /orders/:orderId/lines/:lineId and turns the response into a SaveResult.
import request from "supertest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { createApp } from "../../src/api/app";
import { createStore } from "../../src/api/store";
import type { Order, OrderLine } from "../../src/api/types";
import { QuantityEditor, type SaveResult } from "../../src/ui/QuantityEditor";

afterEach(cleanup);

function setup(orderId: string, lineId: string) {
  const store = createStore();
  const app = createApp(store);
  const line = store.get(orderId)?.lines.find((l) => l.id === lineId);
  if (!line) throw new Error(`Sample data has no line ${orderId}/${lineId}`);

  const requests: number[] = [];
  const onSave = async (quantity: number): Promise<SaveResult> => {
    requests.push(quantity);
    const res = await request(app).patch(`/orders/${orderId}/lines/${lineId}`).send({ quantity });
    if (res.status === 200) {
      const saved = (res.body as Order).lines.find((l) => l.id === lineId) as OrderLine;
      return { ok: true, line: saved };
    }
    return { ok: false, error: (res.body as { error: string }).error };
  };

  render(<QuantityEditor line={line} onSave={onSave} />);
  const input = screen.getByLabelText("Quantity") as HTMLInputElement;
  const button = screen.getByRole("button", { name: "Save" }) as HTMLButtonElement;

  const save = async (value: string) => {
    fireEvent.change(input, { target: { value } });
    await act(async () => {
      fireEvent.click(button);
    });
  };

  return { store, input, button, requests, save };
}

it("saves a valid quantity: shows Saved and updates the order and its total", async () => {
  const { store, save, requests } = setup("SO-1001", "L1");
  await save("18");

  expect(requests).toEqual([18]);
  expect((await screen.findByRole("status")).textContent).toBe("Saved");
  expect(screen.queryByRole("alert")).toBeNull();
  expect(store.get("SO-1001")?.lines[0].quantity).toBe(18);
  expect(store.get("SO-1001")?.totalCents).toBe(18 * 1500 + 20 * 400);
});

it("sends only one request when Save is clicked twice", async () => {
  const { input, button, requests } = setup("SO-1001", "L1");
  fireEvent.change(input, { target: { value: "18" } });

  fireEvent.click(button);
  expect(button.disabled).toBe(true);
  fireEvent.click(button);

  await screen.findByRole("status");
  expect(requests).toEqual([18]);
  expect(button.disabled).toBe(false);
});

it("shows the pack size message and leaves the order unchanged", async () => {
  const { store, save } = setup("SO-1001", "L1");
  await save("7");

  expect((await screen.findByRole("alert")).textContent).toBe("Quantity must be a multiple of 6.");
  expect(screen.queryByRole("status")).toBeNull();
  expect(store.get("SO-1001")?.lines[0].quantity).toBe(12);
  expect(store.get("SO-1001")?.totalCents).toBe(26000);
});

it("shows the pack size of the line being edited", async () => {
  const { save } = setup("SO-1001", "L2");
  await save("15");
  expect((await screen.findByRole("alert")).textContent).toBe("Quantity must be a multiple of 10.");
});

it("shows the range message when the quantity is above 999", async () => {
  const { save } = setup("SO-1001", "L1");
  await save("1002");
  expect((await screen.findByRole("alert")).textContent).toBe("Enter a whole number from 1 to 999.");
});

it("shows the range message when the quantity is zero", async () => {
  const { save } = setup("SO-1001", "L1");
  await save("0");
  expect((await screen.findByRole("alert")).textContent).toBe("Enter a whole number from 1 to 999.");
});

it("shows the range message when the quantity is a decimal", async () => {
  const { save } = setup("SO-1001", "L1");
  await save("12.5");
  expect((await screen.findByRole("alert")).textContent).toBe("Enter a whole number from 1 to 999.");
});

it("shows the locked message when the order is not a draft", async () => {
  const { store, save } = setup("SO-1002", "L1");
  await save("12");
  expect((await screen.findByRole("alert")).textContent).toBe("This order can no longer be changed.");
  expect(store.get("SO-1002")?.lines[0].quantity).toBe(8);
});

it("shows the generic message when the API answers NOT_FOUND", async () => {
  const { store, save } = setup("SO-1001", "L1");
  store.delete("SO-1001");
  await save("18");
  expect((await screen.findByRole("alert")).textContent).toBe("Something went wrong. Please try again.");
});

it("recovers from an error: the next valid save shows Saved and no error", async () => {
  const { store, save } = setup("SO-1001", "L1");
  await save("7");
  await screen.findByRole("alert");

  await save("18");
  expect((await screen.findByRole("status")).textContent).toBe("Saved");
  expect(screen.queryByRole("alert")).toBeNull();
  expect(store.get("SO-1001")?.lines[0].quantity).toBe(18);
});
