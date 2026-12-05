import { useEffect, useRef } from "react";
import { PixelCat } from "./PixelCat";
import type { Cat } from "../types";

/** Celebrates a newly unlocked cat and offers to start feeding her. */
export function UnlockDialog({ cat, onFeed, onClose }: { cat: Cat; onFeed: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal?.();
  }, []);

  return (
    <dialog ref={ref} className="unlock" aria-labelledby="unlock-title" onCancel={onClose}>
      <PixelCat catKey={cat.key} mood="happy" name={cat.name} />
      <h2 id="unlock-title">You unlocked {cat.name}</h2>
      <p>{cat.description}. She showed up because you've answered {cat.unlock_at} questions right.</p>
      <div className="unlock__actions">
        <button type="button" className="button primary" onClick={onFeed} autoFocus>
          Feed {cat.name} next
        </button>
        <button type="button" className="button" onClick={onClose}>
          Keep feeding who I was
        </button>
      </div>
    </dialog>
  );
}
