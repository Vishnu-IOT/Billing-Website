import React, { useEffect, useState } from "react";
import { Button, Modal } from "../ui";

const EMPTY_FORM = {
  name: "",
  phone: "",
  email: "",
  GST: "",
  address: "",
  gstRegistrationType: "UNREGISTERED",
};
const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export default function PartyCreationModal({
  open,
  onClose,
  onSave,
  onCreated,
}) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    if (open) {
      setForm(EMPTY_FORM);
      setFormErrors({});
      setSaveError("");
    }
  }, [open]);

  function validateForm() {
    const errors = {};
    if (!form.name.trim()) errors.name = "Full name is required";
    if (!form.phone.trim()) {
      errors.phone = "Phone number is required";
    } else if (!/^\d{10}$/.test(form.phone)) {
      errors.phone = "Phone number must be exactly 10 digits";
    }
    if (!form.address.trim()) errors.address = "Address is required";
    if (
      form.gstRegistrationType === "REGISTERED" &&
      !GSTIN_PATTERN.test(form.GST.trim().toUpperCase())
    ) {
      errors.GST = "Enter a valid 15-character GSTIN";
    }

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSave(event) {
    event.preventDefault();
    setSaveError("");
    if (!validateForm()) return;

    setSaving(true);
    try {
      const createdParty = await onSave({
        ...form,
        GST:
          form.gstRegistrationType === "REGISTERED"
            ? form.GST.trim().toUpperCase()
            : "",
      });
      if (!createdParty?.id && !createdParty?._id) {
        throw new Error("Party could not be created. Please try again.");
      }
      onCreated(createdParty);
      onClose();
    } catch (error) {
      setSaveError(error?.message || "Could not save party. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add New Party"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="primary"
            type="submit"
            form="b2b-add-party-form"
            loading={saving}
          >
            Save
          </Button>
        </>
      }
    >
      <form
        id="b2b-add-party-form"
        onSubmit={handleSave}
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "var(--sp-4)",
        }}
      >
        {saveError && (
          <div className="um-error-text" role="alert">
            {saveError}
          </div>
        )}
        <div className="form-group">
          <label className="form-label" htmlFor="b2b-party-name">
            Name <span style={{ color: "red" }}>*</span>
          </label>
          <input
            id="b2b-party-name"
            className="form-input"
            value={form.name}
            onChange={(event) =>
              setForm((current) => ({ ...current, name: event.target.value }))
            }
          />
          {formErrors.name && (
            <div className="um-error-text">{formErrors.name}</div>
          )}
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="b2b-party-registration">
            GST Registration Type <span style={{ color: "red" }}>*</span>
          </label>
          <select
            id="b2b-party-registration"
            className="form-input"
            value={form.gstRegistrationType}
            onChange={(event) => {
              const gstRegistrationType = event.target.value;
              setForm((current) => ({
                ...current,
                gstRegistrationType,
                ...(gstRegistrationType === "UNREGISTERED" && { GST: "" }),
              }));
              setFormErrors((current) => ({ ...current, GST: "" }));
            }}
          >
            <option value="REGISTERED">Registered</option>
            <option value="UNREGISTERED">Unregistered</option>
          </select>
        </div>
        <div className="form-grid-2">
          <div className="form-group">
            <label className="form-label" htmlFor="b2b-party-phone">
              Phone <span style={{ color: "red" }}>*</span>
            </label>
            <input
              id="b2b-party-phone"
              className="form-input"
              type="tel"
              value={form.phone}
              onChange={(event) =>
                setForm((current) => ({ ...current, phone: event.target.value }))
              }
            />
            {formErrors.phone && (
              <div className="um-error-text">{formErrors.phone}</div>
            )}
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="b2b-party-email">
              Email <span style={{ color: "black" }}>(Optional)</span>
            </label>
            <input
              id="b2b-party-email"
              className="form-input"
              type="email"
              value={form.email}
              onChange={(event) =>
                setForm((current) => ({ ...current, email: event.target.value }))
              }
            />
          </div>
          {form.gstRegistrationType === "REGISTERED" && (
            <div className="form-group">
              <label className="form-label" htmlFor="b2b-party-gstin">
                GSTIN <span style={{ color: "red" }}>*</span>
              </label>
              <input
                id="b2b-party-gstin"
                className="form-input"
                value={form.GST}
                maxLength={15}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    GST: event.target.value.toUpperCase(),
                  }))
                }
              />
              {formErrors.GST && (
                <div className="um-error-text">{formErrors.GST}</div>
              )}
            </div>
          )}
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="b2b-party-address">
            Address <span style={{ color: "red" }}>*</span>
          </label>
          <textarea
            id="b2b-party-address"
            className="form-textarea"
            value={form.address}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                address: event.target.value,
              }))
            }
          />
          {formErrors.address && (
            <div className="um-error-text">{formErrors.address}</div>
          )}
        </div>
      </form>
    </Modal>
  );
}
