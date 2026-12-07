// @vitest-environment jsdom
// QuantityEditor (SPEC.md, Task 2). onSave is a mock we resolve by hand, to control the "saving" moment.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { OrderLine } from "../src/api/types";
import { QuantityEditor, type SaveResult } from "../src/ui/QuantityEditor";

afterEach(cleanup);

const line: OrderLine = {
  id: "L1",
  sku: "BALL-5",
  description: "Training ball, size 5",
  packSize: 6,
  unitPriceCents: 1500,
  quantity: 12,
};

function setup(lineToEdit: OrderLine = line) {
  let resolve: (result: SaveResult) => void = () => {};
  const onSave = vi.fn((_quantity: number) => new Promise<SaveResult>((r) => (resolve = r)));
  render(<QuantityEditor line={lineToEdit} onSave={onSave} />);
  const input = screen.getByLabelText("Quantity") as HTMLInputElement;
  const button = screen.getByRole("button", { name: "Save" }) as HTMLButtonElement;

  const type = (value: string) => fireEvent.change(input, { target: { value } });
  const finish = (result: SaveResult) => act(async () => resolve(result));
  const saveAndFinish = async (value: string, result: SaveResult) => {
    type(value);
    fireEvent.click(button);
    await finish(result);
  };

  return { onSave, input, button, type, finish, saveAndFinish };
}

// Input and button

it("shows a number input labelled Quantity", () => {
  const { input } = setup();
  expect(input.type).toBe("number");
});

it("starts the input at the line's current quantity", () => {
  const { input } = setup({ ...line, quantity: 30 });
  expect(input.value).toBe("30");
});

it("shows an enabled Save button", () => {
  const { button } = setup();
  expect(button.disabled).toBe(false);
});

it("shows no message before saving", () => {
  setup();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.queryByRole("status")).toBeNull();
});

// Clicking Save

it("does not call onSave until Save is clicked", () => {
  const { onSave, type } = setup();
  type("18");
  expect(onSave).not.toHaveBeenCalled();
});

it("calls onSave with the typed quantity as a number", () => {
  const { onSave, type, button } = setup();
  type("18");
  fireEvent.click(button);
  expect(onSave).toHaveBeenCalledTimes(1);
  expect(onSave).toHaveBeenCalledWith(18);
  expect(typeof onSave.mock.calls[0][0]).toBe("number");
});

it("calls onSave with the current quantity when nothing was typed", () => {
  const { onSave, button } = setup();
  fireEvent.click(button);
  expect(onSave).toHaveBeenCalledWith(12);
});

// While saving

it("disables Save while onSave has not finished", () => {
  const { type, button } = setup();
  type("18");
  fireEvent.click(button);
  expect(button.disabled).toBe(true);
});

it("does not call onSave twice when Save is clicked again while saving", () => {
  const { onSave, type, button } = setup();
  type("18");
  fireEvent.click(button);
  fireEvent.click(button);
  expect(onSave).toHaveBeenCalledTimes(1);
});

it("enables Save again after a success", async () => {
  const { saveAndFinish, button } = setup();
  await saveAndFinish("18", { ok: true, line: { ...line, quantity: 18 } });
  expect(button.disabled).toBe(false);
});

it("enables Save again after an error", async () => {
  const { saveAndFinish, button } = setup();
  await saveAndFinish("7", { ok: false, error: "NOT_PACK_MULTIPLE" });
  expect(button.disabled).toBe(false);
});

// Error messages (role="alert")

it("shows the range message for INVALID_QUANTITY", async () => {
  const { saveAndFinish } = setup();
  await saveAndFinish("0", { ok: false, error: "INVALID_QUANTITY" });
  expect(screen.getByRole("alert").textContent).toBe("Enter a whole number from 1 to 999.");
});

it("shows the pack size message for NOT_PACK_MULTIPLE, with the line's pack size", async () => {
  const { saveAndFinish } = setup();
  await saveAndFinish("7", { ok: false, error: "NOT_PACK_MULTIPLE" });
  expect(screen.getByRole("alert").textContent).toBe("Quantity must be a multiple of 6.");
});

it("uses each line's own pack size in the NOT_PACK_MULTIPLE message", async () => {
  const { saveAndFinish } = setup({ ...line, id: "L2", packSize: 10, quantity: 20 });
  await saveAndFinish("15", { ok: false, error: "NOT_PACK_MULTIPLE" });
  expect(screen.getByRole("alert").textContent).toBe("Quantity must be a multiple of 10.");
});

it("shows the locked message for ORDER_NOT_EDITABLE", async () => {
  const { saveAndFinish } = setup();
  await saveAndFinish("18", { ok: false, error: "ORDER_NOT_EDITABLE" });
  expect(screen.getByRole("alert").textContent).toBe("This order can no longer be changed.");
});

it("shows the generic message for any other error code", async () => {
  for (const error of ["NOT_FOUND", "SERVER_ERROR", ""]) {
    const { saveAndFinish } = setup();
    await saveAndFinish("18", { ok: false, error });
    expect(screen.getByRole("alert").textContent, `error: "${error}"`).toBe("Something went wrong. Please try again.");
    cleanup();
  }
});

it("shows the generic message and enables Save again when onSave throws", async () => {
  const onSave = vi.fn((_quantity: number): Promise<SaveResult> => Promise.reject(new Error("Network down")));
  render(<QuantityEditor line={line} onSave={onSave} />);
  const button = screen.getByRole("button", { name: "Save" }) as HTMLButtonElement;

  await act(async () => {
    fireEvent.click(button);
  });

  expect(screen.getByRole("alert").textContent).toBe("Something went wrong. Please try again.");
  expect(screen.queryByRole("status")).toBeNull();
  expect(button.disabled).toBe(false);
});

it("does not show Saved when there is an error", async () => {
  const { saveAndFinish } = setup();
  await saveAndFinish("7", { ok: false, error: "NOT_PACK_MULTIPLE" });
  expect(screen.queryByRole("status")).toBeNull();
});

// Success (role="status")

it("shows Saved after a success", async () => {
  const { saveAndFinish } = setup();
  await saveAndFinish("18", { ok: true, line: { ...line, quantity: 18 } });
  expect(screen.getByRole("status").textContent).toBe("Saved");
});

it("does not show Saved before onSave finishes", () => {
  const { type, button } = setup();
  type("18");
  fireEvent.click(button);
  expect(screen.queryByRole("status")).toBeNull();
});

it("removes the previous error after a success", async () => {
  const { saveAndFinish } = setup();
  await saveAndFinish("7", { ok: false, error: "NOT_PACK_MULTIPLE" });
  await saveAndFinish("18", { ok: true, line: { ...line, quantity: 18 } });
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByRole("status").textContent).toBe("Saved");
});

it("removes Saved after a later error", async () => {
  const { saveAndFinish } = setup();
  await saveAndFinish("18", { ok: true, line: { ...line, quantity: 18 } });
  await saveAndFinish("7", { ok: false, error: "NOT_PACK_MULTIPLE" });
  expect(screen.queryByRole("status")).toBeNull();
  expect(screen.getByRole("alert").textContent).toBe("Quantity must be a multiple of 6.");
});
