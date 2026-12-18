/**
 * @fileoverview The app's one polite live region: what a screen reader hears
 * when the process changes (`utils/stepAnnouncement.js`).
 *
 * **Mounted empty, from the start**, and only its words change. A live region
 * that arrives already holding its text — as the undo notice did, a
 * `role="status"` portal mounted with the change — is one most screen readers
 * never announce. And it holds a sentence only: the notice's Undo and Dismiss
 * were read out with it.
 *
 * Each message is a node of its own (`key`), so the same words twice — two
 * undos — are two announcements rather than no change.
 *
 * @module components/LiveRegion
 */

/**
 * @param {Object} props
 * @param {{ text: string, key: number }|null} props.message
 */
export function LiveRegion({ message }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-live-region
      className="sr-only"
    >
      {message && <span key={message.key}>{message.text}</span>}
    </div>
  );
}
