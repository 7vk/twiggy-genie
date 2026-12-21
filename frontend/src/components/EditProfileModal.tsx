import { useState, type FormEvent } from "react";
import { api, errorMessage } from "../api";
import type { Profile } from "../types";
import { Modal } from "./Modal";
import { ProfileFields, type ProfileDraft } from "./ProfileFields";

export function EditProfileModal({ user, onClose, onSaved }: { user: Profile; onClose: () => void; onSaved: (p: Profile) => void }) {
  const [draft, setDraft] = useState<ProfileDraft>({
    name: user.name,
    city: user.city,
    address: user.address,
    diet: user.diet,
    allergens: [...user.allergens],
    default_budget: user.default_budget,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const p = await api.updateMe({ ...draft, default_budget: Math.round(draft.default_budget) });
      onSaved(p);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  };

  return (
    <Modal title="Edit profile" onClose={onClose}>
      <form onSubmit={save} className="modal-body">
        <ProfileFields value={draft} onChange={setDraft} idPrefix="edit" />
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving && <span className="spinner" aria-hidden="true" />} Save changes
          </button>
        </div>
      </form>
    </Modal>
  );
}
