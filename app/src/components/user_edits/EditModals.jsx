/**
 * @fileoverview Overlay modals for editing elements and confirming withdrawal.
 * Relations and arguments are revised on their own cards
 * (`text_panel/RelationEditor.jsx`, `text_panel/ArgumentEditor.jsx`).
 * @module components/user_edits/EditModals
 */

import { EditModal } from "./EditModal.jsx";
import { WithdrawReasonModal } from "./WithdrawReasonModal.jsx";

export function EditModals({
  editingEl,
  setEditingEl,
  onEditSave,
  round,
  withdrawingId,
  onWithdrawConfirm,
  onWithdrawCancel,
}) {
  return (
    <>
      {editingEl && (
        <EditModal
          element={editingEl}
          currentRound={round}
          onSave={onEditSave}
          onCancel={() => setEditingEl(null)}
        />
      )}
      {withdrawingId && (
        <WithdrawReasonModal
          elementId={withdrawingId}
          onConfirm={(reason) => onWithdrawConfirm(withdrawingId, reason)}
          onCancel={onWithdrawCancel}
        />
      )}
    </>
  );
}
