import { useId, useRef, useState } from "react";
import type { OrderLine } from "../api/types";

export type SaveResult = { ok: true; line: OrderLine } | { ok: false; error: string };

interface Props {
  line: OrderLine;
  onSave: (quantity: number) => Promise<SaveResult>;
}

type Feedback = { kind: "idle" } | { kind: "saved" } | { kind: "error"; message: string };

function errorMessage(code: string, packSize: number): string {
  switch (code) {
    case "INVALID_QUANTITY":
      return "Enter a whole number from 1 to 999.";
    case "NOT_PACK_MULTIPLE":
      return `Quantity must be a multiple of ${packSize}.`;
    case "ORDER_NOT_EDITABLE":
      return "This order can no longer be changed.";
    default:
      return "Something went wrong. Please try again.";
  }
}

export function QuantityEditor({ line, onSave }: Props) {
  const inputId = useId();
  const [value, setValue] = useState(String(line.quantity));
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>({ kind: "idle" });
  // The disabled button stops clicks after React re-renders; the ref also stops
  // a second click that arrives before that re-render.
  const inFlight = useRef(false);

  async function handleSave() {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setFeedback({ kind: "idle" });
    try {
      const result = await onSave(Number(value));
      setFeedback(
        result.ok ? { kind: "saved" } : { kind: "error", message: errorMessage(result.error, line.packSize) },
      );
    } catch {
      // A network failure or a rejected promise shows the generic message.
      setFeedback({ kind: "error", message: errorMessage("UNKNOWN", line.packSize) });
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <div>
      <p>{line.description}</p>
      <label htmlFor={inputId}>Quantity</label>
      <input
        id={inputId}
        type="number"
        min={1}
        max={999}
        step={line.packSize}
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <button type="button" onClick={handleSave} disabled={saving}>
        Save
      </button>
      {feedback.kind === "error" && <p role="alert">{feedback.message}</p>}
      {feedback.kind === "saved" && <p role="status">Saved</p>}
    </div>
  );
}
