// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { OrderLineEditor } from "./order-line-editor";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const catalogs = {
  garments: [
    { id: "11111111-1111-4111-8111-111111111111", kind: "garment" as const, garmentLayer: "upper" as const, name: "Remera", options: [] },
    { id: "11111111-1111-4111-8111-111111111112", kind: "garment" as const, garmentLayer: "lower" as const, name: "Short", options: [] },
  ],
  flags: [{ id: "22222222-2222-4222-8222-222222222222", kind: "flag" as const, garmentLayer: null, name: "Bandera", options: [] }],
  bags: [],
  shields: [
    { id: "33333333-3333-4333-8333-333333333333", kind: "shield" as const, garmentLayer: null, name: "Escudo A", options: [] },
    { id: "33333333-3333-4333-8333-333333333334", kind: "shield" as const, garmentLayer: null, name: "Escudo B", options: [] },
  ],
  necklines: [], upperPatterns: [], lowerPatterns: [], fabrics: [], extras: [],
};

describe("OrderLineEditor", () => {
  afterEach(cleanup);

  function choose(label: string, option: string) {
    fireEvent.click(screen.getByRole("combobox", { name: label }));
    fireEvent.click(screen.getByRole("option", { name: option }));
  }

  it("serializes multiple lines and allows reordering without drag and drop", () => {
    const { container } = render(<OrderLineEditor catalogs={catalogs} />);
    fireEvent.click(screen.getByRole("button", { name: "Agregar renglón" }));
    const quantities = screen.getAllByLabelText("Cantidad");
    fireEvent.change(quantities[1]!, { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Subir renglón 2" }));
    const payload = JSON.parse(container.querySelector('input[name="lines"]')?.getAttribute("value") ?? "[]") as Array<{ quantity: number; position: number }>;
    expect(payload).toHaveLength(2);
    expect(payload[0]?.quantity).toBe(3);
    expect(payload.map((line) => line.position)).toEqual([0, 1]);
  });

  it("serializes an editable line name used to distinguish rows", () => {
    const { container } = render(<OrderLineEditor catalogs={catalogs} />);
    fireEvent.click(screen.getByRole("button", { name: "Editar nombre del renglón 1" }));
    fireEvent.change(screen.getByLabelText("Nombre del renglón 1"), { target: { value: "  Conjunto adulto  " } });
    fireEvent.blur(screen.getByLabelText("Nombre del renglón 1"));

    expect(screen.getByText("Conjunto adulto")).toBeTruthy();
    expect(screen.getByText("Ocultar detalle")).toBeTruthy();
    const payload = JSON.parse(container.querySelector('input[name="lines"]')?.getAttribute("value") ?? "[]") as Array<{ name: string | null }>;
    expect(payload[0]?.name).toBe("Conjunto adulto");
  });

  it("applies a name saved from another tab without resetting the other line fields", () => {
    const initialLine = { line_id: "11111111-1111-4111-8111-111111111111", position: 0, line_type: "individual" as const, name: "Nombre viejo", quantity: 2, color: "Azul" };
    const { container, rerender } = render(<OrderLineEditor catalogs={catalogs} initialLines={[initialLine]} lineNames={[{ id: initialLine.line_id, name: "Nombre viejo" }]} />);
    rerender(<OrderLineEditor catalogs={catalogs} initialLines={[initialLine]} lineNames={[{ id: initialLine.line_id, name: "Nombre nuevo" }]} />);

    expect(screen.getByText("Nombre nuevo")).toBeTruthy();
    const payload = JSON.parse(container.querySelector('input[name="lines"]')?.getAttribute("value") ?? "[]") as Array<{ name: string | null; quantity: number; color: string | null }>;
    expect(payload[0]).toMatchObject({ name: "Nombre nuevo", quantity: 2, color: "Azul" });
  });

  it("serializes multiple shields on one line", () => {
    const { container } = render(<OrderLineEditor catalogs={catalogs} />);
    const shields = container.querySelectorAll('input[type="checkbox"]');
    fireEvent.click(shields[0]!);
    fireEvent.click(shields[1]!);
    const payload = JSON.parse(container.querySelector('input[name="lines"]')?.getAttribute("value") ?? "[]") as Array<{ shield_product_ids?: string[] }>;
    expect(payload[0]?.shield_product_ids).toEqual(["33333333-3333-4333-8333-333333333333", "33333333-3333-4333-8333-333333333334"]);
  });

  it("hides the missing-options message when legacy options are available", () => {
    const catalogsWithLegacyOptions = {
      ...catalogs,
      necklines: [{ id: "44444444-4444-4444-8444-444444444444", name: "Cuello redondo" }],
    };
    render(<OrderLineEditor catalogs={catalogsWithLegacyOptions} />);
    choose("Producto de catálogo", "Remera");
    expect(screen.queryByText("Este producto no tiene opciones configuradas.")).toBeNull();
  });

  it("shows the missing-options message when no options are available", () => {
    render(<OrderLineEditor catalogs={catalogs} />);
    choose("Producto de catálogo", "Remera");
    expect(screen.getByText("Este producto no tiene opciones configuradas.")).not.toBeNull();
  });

  it("shows one message for a set with no configured part options", () => {
    render(<OrderLineEditor catalogs={catalogs} />);
    choose("Tipo de renglón", "Conjunto");
    expect(screen.getAllByText("No hay opciones configuradas para las partes seleccionadas.")).toHaveLength(1);
    expect(screen.queryAllByText("Este producto no tiene opciones configuradas.")).toHaveLength(0);
  });

  it("shows the same part configuration for a premium set", () => {
    render(<OrderLineEditor catalogs={catalogs} />);
    choose("Tipo de renglón", "Conjunto premium");
    expect(screen.getByLabelText("Parte superior")).toBeTruthy();
    expect(screen.getByLabelText("Parte inferior")).toBeTruthy();
    expect(screen.getAllByText("No hay opciones configuradas para las partes seleccionadas.")).toHaveLength(1);
  });
});
