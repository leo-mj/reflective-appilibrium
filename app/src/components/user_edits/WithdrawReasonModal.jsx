import { useState } from "react";
import { ModalShell } from "./ModalShell.jsx";
import { C } from "../../constants/colors.js";

/**
 * What each way of setting an element aside says. Withhold leaves it held
 * neither way (withdrawn); Reject holds it false, its negation being what the
 * simulation and the scores then read.
 */
const WORDING = {
  withhold: {
    title: (id) => `Withhold ${id}?`,
    subtitle:
      "It will be held neither true nor false: withdrawn. You may record a reason.",
    save: "Withhold",
  },
  reject: {
    title: (id) => `Reject ${id}?`,
    subtitle:
      "It will be held false: its negation is what you hold. You may record a reason.",
    save: "Reject",
  },
};

/**
 * Modal that asks for an optional reason when withholding or rejecting an
 * element.
 *
 * @param {Object}   props
 * @param {string}   props.elementId          - ID of the element being set aside.
 * @param {"withhold"|"reject"} [props.verb]  - Which way it is set aside.
 * @param {function} props.onConfirm          - Called with the reason string (may be empty).
 * @param {function} props.onCancel           - Called when the user cancels.
 */
export function WithdrawReasonModal({
  elementId,
  verb = "withhold",
  onConfirm,
  onCancel,
}) {
  const [reason, setReason] = useState("");
  const wording = WORDING[verb];

  return (
    <ModalShell
      title={wording.title(elementId)}
      subtitle={wording.subtitle}
      onCancel={onCancel}
      onSave={() => onConfirm(reason)}
      saveLabel={wording.save}
      saveDisabled={false}
    >
      <textarea
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Reason (optional)…"
        aria-label="Reason (optional)"
        rows={3}
        style={{
          width: "100%",
          boxSizing: "border-box",
          background: C.bg,
          border: `1px solid ${C.border}`,
          borderRadius: 4,
          color: C.text,
          fontSize: 12,
          padding: "8px 10px",
          resize: "vertical",
        }}
      />
    </ModalShell>
  );
}
