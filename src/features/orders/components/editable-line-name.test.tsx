// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { updateOrderLineNameAction } from "../detail-actions";
import { EditableLineName } from "./editable-line-name";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("../detail-actions", () => ({ updateOrderLineNameAction: vi.fn() }));

const orderId = "11111111-1111-4111-8111-111111111111";
const lineId = "22222222-2222-4222-8222-222222222222";
const version = "2026-11-28T03:00:00.000Z";

describe("EditableLineName", () => {
  beforeEach(() => {
    refresh.mockReset();
    vi.mocked(updateOrderLineNameAction).mockReset();
  });

  afterEach(cleanup);

  it("saves the trimmed name on blur and refreshes the order", async () => {
    vi.mocked(updateOrderLineNameAction).mockResolvedValue({
      status: "success",
      message: "Nombre del renglón actualizado.",
      toastId: "name-saved",
      updatedOrder: { id: orderId, updatedAt: version },
      line: { id: lineId, name: "Conjunto adulto" },
    });
    const onSaved = vi.fn();
    render(<EditableLineName expectedUpdatedAt={version} fallback="Conjunto" lineId={lineId} name={null} onSaved={onSaved} orderId={orderId} position={0} />);

    fireEvent.click(screen.getByRole("button", { name: "Editar nombre del renglón 1" }));
    fireEvent.change(screen.getByLabelText("Nombre del renglón 1"), { target: { value: "  Conjunto adulto  " } });
    fireEvent.blur(screen.getByLabelText("Nombre del renglón 1"));

    await waitFor(() => expect(updateOrderLineNameAction).toHaveBeenCalledTimes(1));
    const formData = vi.mocked(updateOrderLineNameAction).mock.calls[0]?.[1] as FormData;
    expect(formData.get("name")).toBe("Conjunto adulto");
    expect(formData.get("expectedUpdatedAt")).toBe(version);
    expect(formData.get("orderId")).toBe(orderId);
    expect(formData.get("lineId")).toBe(lineId);
    expect(onSaved).toHaveBeenCalledWith("Conjunto adulto", version);
    expect(refresh).toHaveBeenCalled();
    expect(screen.getByText("Conjunto adulto")).toBeTruthy();
  });

  it("cancels with Escape without calling the action", () => {
    render(<EditableLineName expectedUpdatedAt={version} fallback="Conjunto" lineId={lineId} name="Conjunto adulto" orderId={orderId} position={0} />);

    fireEvent.click(screen.getByRole("button", { name: "Editar nombre del renglón 1" }));
    const input = screen.getByLabelText("Nombre del renglón 1");
    fireEvent.change(input, { target: { value: "Otro nombre" } });
    fireEvent.keyDown(input, { key: "Escape" });

    expect(updateOrderLineNameAction).not.toHaveBeenCalled();
    expect(screen.getByText("Conjunto adulto")).toBeTruthy();
  });
});
