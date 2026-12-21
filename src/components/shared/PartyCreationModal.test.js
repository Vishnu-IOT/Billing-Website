import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import PartyCreationModal from "./PartyCreationModal";

describe("PartyCreationModal", () => {
  test("creates a party and returns it for immediate selection", async () => {
    const party = { id: 17, name: "Shree Stores" };
    const onSave = jest.fn().mockResolvedValue(party);
    const onCreated = jest.fn();
    const onClose = jest.fn();
    render(
      <PartyCreationModal
        open
        onClose={onClose}
        onSave={onSave}
        onCreated={onCreated}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Name/), {
      target: { value: "Shree Stores" },
    });
    fireEvent.change(screen.getByLabelText(/Phone/), {
      target: { value: "9876543210" },
    });
    fireEvent.change(screen.getByLabelText(/Address/), {
      target: { value: "Chennai" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith({
        name: "Shree Stores",
        phone: "9876543210",
        email: "",
        GST: "",
        address: "Chennai",
        gstRegistrationType: "UNREGISTERED",
      });
    });
    expect(onCreated).toHaveBeenCalledWith(party);
    expect(onClose).toHaveBeenCalled();
  });

  test("shows validation errors and does not save invalid party details", () => {
    const onSave = jest.fn();
    render(
      <PartyCreationModal
        open
        onClose={jest.fn()}
        onSave={onSave}
        onCreated={jest.fn()}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Name/), {
      target: { value: "Shree Stores" },
    });
    fireEvent.change(screen.getByLabelText(/Phone/), {
      target: { value: "123" },
    });
    fireEvent.change(screen.getByLabelText(/Address/), {
      target: { value: "Chennai" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByText("Phone number must be exactly 10 digits")).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
  });
});
