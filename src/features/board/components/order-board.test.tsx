// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor, cleanup, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { confirmOrderPaymentAction, getOrderQuickViewAction, moveOrderAction, reconcileOrderAction, reconcileOrderLabelAction, reverseOrderPaymentAction, setOrderLabelAction } from "../actions";
import { archiveDeliveredOrderAction, cancelOrderAction } from "@/features/orders/cancellation-actions";
import { useMutationToast } from "@/hooks/use-mutation-toast";
import { OrderBoard } from "./order-board";

vi.mock("next/link", () => ({ default: ({ children, prefetch, ...props }: { children: React.ReactNode; prefetch?: boolean } & React.AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} data-prefetch={String(prefetch)}>{children}</a> }));
vi.mock("@/hooks/use-mutation-toast", () => ({ useMutationToast: vi.fn() }));
const thumbnailRenderCount = vi.hoisted(() => ({ value: 0 }));
vi.mock("./order-design-thumbnail", () => ({ OrderDesignThumbnail: () => { thumbnailRenderCount.value += 1; return null; } }));
vi.mock("./order-quick-view", async () => await vi.importActual<typeof import("./order-quick-view")>("./order-quick-view"));
vi.mock("../actions", () => ({
  confirmOrderPaymentAction: vi.fn(),
  getOrderQuickViewAction: vi.fn(),
  moveOrderAction: vi.fn(),
  reconcileOrderAction: vi.fn(),
  reconcileOrderLabelAction: vi.fn(),
  reverseOrderPaymentAction: vi.fn(),
  setOrderLabelAction: vi.fn(),
}));
vi.mock("@/features/orders/cancellation-actions", () => ({
  archiveDeliveredOrderAction: vi.fn(),
  cancelOrderAction: vi.fn(),
}));
const receivedId = "11111111-1111-4111-8111-111111111111";
const paidId = "22222222-2222-4222-8222-222222222222";
const deliveredId = "55555555-5555-4555-8555-555555555555";
const order = {
  id: "33333333-3333-4333-8333-333333333333",
  publicNumber: 7,
  customerName: "Equipo M11",
  teamName: "Equipo M11",
  quantity: 1,
  label: null,
  productName: "SUP1",
  promisedDeliveryDate: "2026-08-13",
  currentStageId: receivedId,
  updatedAt: "2026-08-12T19:00:00.000Z",
  primaryDesignImage: null,
  totalAmount: 100,
  paymentConfirmedAt: null,
};

const columns = [
  { id: receivedId, code: "received", name: "Pedido recibido", position: 0, orders: [order] },
  { id: paidId, code: "paid", name: "Pagado", position: 1, orders: [] },
  { id: deliveredId, code: "delivered", name: "Entregado", position: 2, orders: [] },
];

const blockedCancellationSelections = [
  { label: "a delivered order", orders: [{ ...order, currentStageId: deliveredId }] },
  { label: "an order in the paid stage", orders: [{ ...order, currentStageId: paidId }] },
  {
    label: "a mixed normal and delivered selection",
    orders: [order, { ...order, id: "44444444-4444-4444-8444-444444444444", publicNumber: 8, currentStageId: deliveredId }],
  },
  {
    label: "a mixed normal and paid selection",
    orders: [order, { ...order, id: "44444444-4444-4444-8444-444444444444", publicNumber: 8, currentStageId: paidId }],
  },
  {
    label: "an order with an active payment moved to an operational stage",
    orders: [{ ...order, paymentConfirmedAt: "2026-08-12T19:01:00.000Z" }],
  },
];

beforeEach(() => {
  thumbnailRenderCount.value = 0;
  vi.mocked(confirmOrderPaymentAction).mockReset();
  vi.mocked(getOrderQuickViewAction).mockReset();
  vi.mocked(moveOrderAction).mockReset();
  vi.mocked(reconcileOrderAction).mockReset();
  vi.mocked(reconcileOrderLabelAction).mockReset();
  vi.mocked(reverseOrderPaymentAction).mockReset();
  vi.mocked(setOrderLabelAction).mockReset();
  vi.mocked(archiveDeliveredOrderAction).mockReset();
  vi.mocked(cancelOrderAction).mockReset();
});

afterEach(() => cleanup());

function choosePaid() {
  fireEvent.click(within(getOrderCard()).getByText("Mostrar movimiento"));
  const trigger = screen.getByRole("combobox", { name: "Mover PED-000007 a" });
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole("option", { name: "Pagado" }));
  fireEvent.click(screen.getByRole("button", { name: "Mover pedido" }));
}

function getColumn(name: string) {
  const column = screen.getByRole("heading", { name: new RegExp(`^${name}$`) }).closest("section");
  if (!(column instanceof HTMLElement)) throw new Error(`No se encontró la columna ${name}.`);
  return column;
}

function getOrderCard(publicNumber = 7) {
  const card = screen.getByRole("button", { hidden: true, name: `Vista rápida de PED-${String(publicNumber).padStart(6, "0")}` }).closest("article");
  if (!(card instanceof HTMLElement)) throw new Error("No se encontró la tarjeta del pedido.");
  return card;
}

describe("unknown move outcomes", () => {
  it.each([
    { canonicalStageId: receivedId, expectedColumn: "Pedido recibido" },
    { canonicalStageId: deliveredId, expectedColumn: "Entregado" },
    { canonicalStageId: null, expectedColumn: "Diseño" },
  ])("uses canonical state only when available ($expectedColumn)", async ({ canonicalStageId, expectedColumn }) => {
    const hasSnapshot = canonicalStageId !== null;
    const message = hasSnapshot ? "Estado actualizado. Verificá el pedido antes de continuar." : "Estado no confirmado. Recargá el tablero para verificar el movimiento.";
    vi.mocked(moveOrderAction).mockResolvedValue({
      status: "error", outcomeUnknown: true, message,
      ...(canonicalStageId ? { reconciledOrder: { currentStageId: canonicalStageId, updatedAt: "2026-08-12T19:02:00.000Z" } } : {}),
    });
    const designId = "66666666-6666-4666-8666-666666666666";
    render(<OrderBoard canConfirmPayment={false} canCreateOrders={false} initialColumns={[...columns, { id: designId, code: "design", name: "Diseño", position: 3, orders: [] }]} />);
    fireEvent.click(within(getOrderCard()).getByText("Mostrar movimiento"));
    fireEvent.click(screen.getByRole("combobox", { name: "Mover PED-000007 a" }));
    fireEvent.click(screen.getByRole("option", { name: "Diseño" }));
    fireEvent.click(screen.getByRole("button", { name: "Mover pedido" }));

    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain(message));
    expect(screen.getByTestId("board-announcement").textContent).toBe(message);
    expect(getOrderCard().closest("section")).toBe(getColumn(expectedColumn));
    expect(moveOrderAction).toHaveBeenCalledTimes(1);
    expect(reconcileOrderAction).not.toHaveBeenCalled();
  });
});

describe("order board bulk lifecycle actions", () => {
  it("shows selection checkboxes only when lifecycle management is allowed", () => {
    render(<OrderBoard canConfirmPayment={false} canCreateOrders={false} canManageOrderLifecycle={false} initialColumns={columns} />);
    expect(screen.queryByRole("checkbox")).toBeNull();

    cleanup();
    render(<OrderBoard canConfirmPayment={false} canCreateOrders={false} canManageOrderLifecycle initialColumns={columns} />);
    expect(screen.getByRole("checkbox", { name: "Seleccionar PED-000007" })).toBeTruthy();
  });

  it("drops selected orders hidden by filters and does not restore them when filters clear", () => {
    const laterOrder = { ...order, id: "44444444-4444-4444-8444-444444444444", publicNumber: 8, promisedDeliveryDate: "2026-08-20" };
    render(<OrderBoard canConfirmPayment={false} canCreateOrders={false} canManageOrderLifecycle initialColumns={[{ ...columns[0], orders: [order, laterOrder] }, columns[1], columns[2]]} />);

    fireEvent.click(screen.getByRole("checkbox", { name: "Seleccionar PED-000007" }));
    fireEvent.click(screen.getByText("Filtros", { exact: true }));
    fireEvent.change(screen.getByLabelText("Desde"), { target: { value: "2026-08-14" } });
    expect(screen.getByRole("button", { name: "Vista rápida de PED-000008" })).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Acciones para pedidos seleccionados" })).toBeNull();

    fireEvent.change(screen.getByLabelText("Desde"), { target: { value: "" } });
    expect(screen.getByRole("checkbox", { name: "Seleccionar PED-000007" }).getAttribute("data-state")).toBe("unchecked");
    expect(screen.queryByRole("button", { name: "Anular pedidos (1)" })).toBeNull();
  });

  it.each(blockedCancellationSelections)("blocks cancellation for $label", ({ orders }) => {
    const selectedColumns = columns.map((column) => ({
      ...column,
      orders: orders.filter((selectedOrder) => selectedOrder.currentStageId === column.id),
    }));
    render(<OrderBoard canConfirmPayment={false} canCreateOrders={false} canManageOrderLifecycle initialColumns={selectedColumns} />);

    for (const selectedOrder of orders) {
      fireEvent.click(screen.getByRole("checkbox", { name: `Seleccionar PED-${String(selectedOrder.publicNumber).padStart(6, "0")}` }));
    }

    const cancelButton = screen.getByRole("button", { name: `Anular pedidos (${orders.length})` });
    expect(cancelButton.hasAttribute("disabled")).toBe(true);
    expect(cancelButton.getAttribute("aria-describedby")).toBeTruthy();
    expect(screen.getByText(/no se pueden anular pedidos pagados o entregados/i)).toBeTruthy();
    fireEvent.click(cancelButton);
    expect(cancelOrderAction).not.toHaveBeenCalled();
  });

  it("does not allow archiving a paid order before it reaches the delivered stage", () => {
    const paidOrder = { ...order, currentStageId: paidId, paymentConfirmedAt: "2026-08-12T19:01:00.000Z" };
    render(<OrderBoard canConfirmPayment canCreateOrders={false} canManageOrderLifecycle initialColumns={[{ ...columns[0], orders: [] }, { ...columns[1], orders: [paidOrder] }, columns[2]]} />);

    fireEvent.click(screen.getByRole("checkbox", { name: "Seleccionar PED-000007" }));

    expect(screen.getByRole("button", { name: "Archivar entregados (0)" }).hasAttribute("disabled")).toBe(true);
  });

  it("keeps board controls and stage labels sticky while scrolling", () => {
    render(<OrderBoard canConfirmPayment={false} canCreateOrders={false} canManageOrderLifecycle initialColumns={columns} />);

    const stickyControls = screen.getByTestId("board-sticky-controls");
    expect(stickyControls.className).toContain("sticky");
    expect(within(stickyControls).getByTestId("board-filters")).toBeTruthy();
    expect(within(stickyControls).getByTestId("mobile-stage-selector")).toBeTruthy();
    expect(getColumn("Pedido recibido").querySelector("header")?.className).toContain("sticky");
  });

  it("shares the cancellation reason, prevents movement while pending, and retains only failed selections", async () => {
    const secondOrder = { ...order, id: "44444444-4444-4444-8444-444444444444", publicNumber: 8 };
    let resolveFirst!: (value: Awaited<ReturnType<typeof cancelOrderAction>>) => void;
    vi.mocked(cancelOrderAction)
      .mockReturnValueOnce(new Promise((resolve) => { resolveFirst = resolve; }))
      .mockResolvedValueOnce({ status: "error", code: "version_conflict", message: "El pedido cambió en otra sesión. Actualizá el Archivo e intentá nuevamente.", toastId: "cancel-failed" });
    render(<OrderBoard canConfirmPayment={false} canCreateOrders={false} canManageOrderLifecycle initialColumns={[{ ...columns[0], orders: [order, secondOrder] }, columns[1], columns[2]]} />);

    fireEvent.click(screen.getByRole("checkbox", { name: "Seleccionar PED-000007" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Seleccionar PED-000008" }));
    fireEvent.click(screen.getByRole("button", { name: "Anular pedidos (2)" }));
    fireEvent.change(screen.getByRole("textbox", { name: /Motivo de anulación/ }), { target: { value: "Cambio solicitado" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar anulación" }));

    await waitFor(() => expect(cancelOrderAction).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("button", { hidden: true, name: "No se puede arrastrar PED-000007" }).hasAttribute("disabled")).toBe(true);
    expect(within(getOrderCard()).getByRole("checkbox", { hidden: true, name: "Seleccionar PED-000007" }).hasAttribute("disabled")).toBe(true);
    fireEvent.click(within(getOrderCard()).getByText("Mostrar movimiento"));
    expect(screen.getByRole("combobox", { hidden: true, name: "Mover PED-000007 a" }).hasAttribute("disabled")).toBe(true);

    const submittedReasons = vi.mocked(cancelOrderAction).mock.calls.map(([, formData]) => formData.get("reason"));
    expect(submittedReasons).toEqual(["Cambio solicitado", "Cambio solicitado"]);

    resolveFirst({
      status: "success",
      message: "Pedido anulado y enviado al Archivo.",
      toastId: "cancelled",
      order: { order_id: order.id, lifecycle_state: "cancelled", updated_at: order.updatedAt, cancelled_at: order.updatedAt },
    });

    await waitFor(() => expect(screen.queryByRole("button", { hidden: true, name: "Vista rápida de PED-000007" })).toBeNull());
    expect(screen.getByRole("button", { hidden: true, name: "Vista rápida de PED-000008" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Seleccionar PED-000008" }).getAttribute("data-state")).toBe("checked");
    expect(screen.getByRole("alert").textContent).toContain("El pedido cambió en otra sesión");
    expect(screen.getByRole("alert").textContent).toContain("PED-000008");
    expect(screen.getByTestId("board-announcement").textContent).toContain("Se anuló 1 de 2 pedidos");
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull(), { timeout: 4500 });
    expect(screen.queryByText("Pedido anulado y enviado al Archivo.")).toBeNull();
  });

  it("archives only selected delivered orders and reports ineligible orders independently", async () => {
    const receivedOrder = { ...order, id: "44444444-4444-4444-8444-444444444444", publicNumber: 8 };
    const deliveredOrder = { ...order, currentStageId: deliveredId, publicNumber: 9 };
    vi.mocked(archiveDeliveredOrderAction).mockResolvedValue({ status: "success", message: "Pedido entregado archivado.", toastId: "archived", order: { order_id: order.id, public_number: 9, lifecycle_state: "archived", updated_at: order.updatedAt } });
    render(<OrderBoard canConfirmPayment={false} canCreateOrders={false} canManageOrderLifecycle initialColumns={[{ ...columns[0], orders: [receivedOrder] }, columns[1], { ...columns[2], orders: [deliveredOrder] }]} />);

    fireEvent.click(screen.getByRole("checkbox", { name: "Seleccionar PED-000008" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Seleccionar PED-000009" }));
    fireEvent.click(screen.getByRole("button", { name: "Archivar entregados (1)" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar archivo" }));

    await waitFor(() => expect(archiveDeliveredOrderAction).toHaveBeenCalledTimes(1));
    const formData = vi.mocked(archiveDeliveredOrderAction).mock.calls[0]?.[1] as FormData;
    expect(formData.get("orderId")).toBe(deliveredOrder.id);
    await waitFor(() => expect(screen.queryByRole("button", { hidden: true, name: "Vista rápida de PED-000009" })).toBeNull());
    expect(screen.getByRole("button", { hidden: true, name: "Vista rápida de PED-000008" })).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("Solo se pueden archivar pedidos de la etapa Entregado");
  });

  it("shows one minimal aggregate success notice without repeating per-order success", async () => {
    const deliveredOrder = { ...order, currentStageId: deliveredId };
    vi.mocked(archiveDeliveredOrderAction).mockResolvedValue({ status: "success", message: "Pedido entregado archivado.", toastId: "archived", order: { order_id: order.id, public_number: 7, lifecycle_state: "archived", updated_at: order.updatedAt } });
    render(<OrderBoard canConfirmPayment={false} canCreateOrders={false} canManageOrderLifecycle initialColumns={[{ ...columns[0], orders: [] }, columns[1], { ...columns[2], orders: [deliveredOrder] }]} />);

    fireEvent.click(screen.getByRole("checkbox", { name: "Seleccionar PED-000007" }));
    fireEvent.click(screen.getByRole("button", { name: "Archivar entregados (1)" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar archivo" }));

    const successNotice = (await screen.findAllByText("Se archivó 1 pedido.")).find((element) => element.getAttribute("role") === "status");
    expect(successNotice).toBeTruthy();
    if (!successNotice) throw new Error("No se encontró el aviso breve de éxito.");
    expect(successNotice.className).toContain("bg-success");
    expect(successNotice.className).toContain("text-success-foreground");
    expect(successNotice.className).toContain("rounded-xl");
    expect(screen.queryByText("Pedido entregado archivado.")).toBeNull();
    expect(vi.mocked(useMutationToast)).toHaveBeenLastCalledWith(expect.objectContaining({ status: "success" }), 4000);
  });
});

describe("order board payment confirmation", () => {
  it("marks mixed orders with both bag and flag badges without replacing existing labels", () => {
    render(<OrderBoard canConfirmPayment={false} canCreateOrders={false} initialColumns={[{ ...columns[0], orders: [{ ...order, specialProductTypes: ["bag", "flag"], label: "urgent" }] }, columns[1], columns[2]]} />);
    const card = getOrderCard();
    expect(within(card).getByLabelText("Contiene bolsos").textContent).toContain("Bolso");
    expect(within(card).getByLabelText("Contiene banderas").textContent).toContain("Bandera");
    expect(within(card).getByText("Entrega prometida")).toBeTruthy();
  });

  it("does not infer special product types from product names", () => {
    render(<OrderBoard canConfirmPayment={false} canCreateOrders={false} initialColumns={[{ ...columns[0], orders: [{ ...order, productName: "Bolso y bandera estampados" }] }, columns[1], columns[2]]} />);
    expect(within(getOrderCard()).queryByLabelText("Contiene bolsos")).toBeNull();
    expect(within(getOrderCard()).queryByLabelText("Contiene banderas")).toBeNull();
  });
  it("renders the promised delivery date with the operational card format", () => {
    render(<OrderBoard canConfirmPayment={false} canCreateOrders={false} initialColumns={columns} />);

    const card = getOrderCard();
    expect(within(card).getByText("13 - 08 - 2026")).toBeTruthy();
    expect(within(card).getByText("Entrega prometida")).toBeTruthy();
    expect(within(card).getByText("Entrega prometida").parentElement?.className).toContain("bg-warning");
  });

  it("renders the new label with a full-card color and reference", () => {
    render(<OrderBoard canConfirmPayment canCreateOrders={false} initialColumns={[{ ...columns[0], orders: [{ ...order, label: "ready_for_delivery" }] }, columns[1], columns[2]]} />);

    expect(within(getOrderCard()).getByText("APROBADO PARA ENTREGA")).toBeTruthy();
    expect(getOrderCard().className).toContain("bg-success");

    fireEvent.click(screen.getByText("Referencia de etiquetas"));

    expect(screen.getByText("Pedido listo para entregar.")).toBeTruthy();
    expect(screen.getByText("Falta completar la terminación.")).toBeTruthy();
    expect(screen.getByText("Falta limpiar antes de entregar.")).toBeTruthy();
  });

  it("selects one stage and supports arrow-key navigation", () => {
    render(<OrderBoard canConfirmPayment canCreateOrders={false} initialColumns={columns} />);

    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(columns.length);
    expect(tabs[0]?.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByTestId("mobile-stage-panel-received").classList.contains("block")).toBe(true);
    expect(screen.getByTestId("mobile-stage-panel-paid").classList.contains("hidden")).toBe(true);

    fireEvent.click(tabs[1]);
    expect(tabs[1]?.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByTestId("mobile-stage-panel-received").classList.contains("hidden")).toBe(true);
    expect(screen.getByTestId("mobile-stage-panel-paid").classList.contains("block")).toBe(true);

    fireEvent.keyDown(tabs[1], { key: "ArrowRight" });
    expect(tabs[2]?.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(tabs[2]);
  });

  it("opens the confirmation dialog without moving the card", () => {
    render(<OrderBoard canConfirmPayment canCreateOrders={false} initialColumns={columns} />);
    const initialThumbnailRenderCount = thumbnailRenderCount.value;

    choosePaid();

    expect(thumbnailRenderCount.value).toBe(initialThumbnailRenderCount);
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Confirmar cobro" })).toBeTruthy();
    expect(within(screen.getByRole("alertdialog")).getByText("Equipo M11", { exact: true })).toBeTruthy();
    expect(screen.getByText("$ 100,00")).toBeTruthy();
    expect(screen.getByText("Destino")).toBeTruthy();
    expect(screen.getAllByText("Pagado").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByTestId("board-announcement").textContent).toContain("Se abrió la confirmación de cobro");
    expect(confirmOrderPaymentAction).not.toHaveBeenCalled();
    expect(screen.getByTestId("board-announcement").textContent).toContain("PED-000007");
  });

  it("cancels without mutation and confirms through the payment action", async () => {
    vi.mocked(confirmOrderPaymentAction).mockResolvedValue({ status: "success", message: "ok", toastId: "success", paymentId: "payment-id", reconciledOrder: { ...order, currentStageId: paidId, paymentConfirmedAt: "2026-08-12T19:01:00.000Z" } });
    render(<OrderBoard canConfirmPayment canCreateOrders={false} initialColumns={columns} />);

    choosePaid();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByTestId("board-announcement").textContent).toContain("Cancelaste");

    choosePaid();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar cobro" }));
    await waitFor(() => expect(confirmOrderPaymentAction).toHaveBeenCalledTimes(1));
    const formData = vi.mocked(confirmOrderPaymentAction).mock.calls[0]?.[1] as FormData;
    expect(formData.get("orderId")).toBe(order.id);
    expect(formData.get("expectedUpdatedAt")).toBe(order.updatedAt);
  });

  it("replaces the board order with the canonical paid snapshot after success", async () => {
    vi.mocked(confirmOrderPaymentAction).mockResolvedValue({
      status: "success",
      message: "PED-000007 quedó confirmado como Pagado.",
      toastId: "success",
      paymentId: "payment-id",
      reconciledOrder: { ...order, currentStageId: paidId, updatedAt: "2026-08-12T19:01:00.000Z", paymentConfirmedAt: "2026-08-12T19:01:00.000Z" },
    });
    render(<OrderBoard canConfirmPayment canCreateOrders={false} initialColumns={columns} />);

    choosePaid();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar cobro" }));

    await waitFor(() => expect(confirmOrderPaymentAction).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(within(getColumn("Pagado")).getByRole("link", { name: /^Equipo M11$/ })).toBeTruthy());
    const successMessage = screen.getAllByText("PED-000007 quedó confirmado como Pagado.").find((element) => !element.closest("[data-testid=board-announcement]"));
    expect(successMessage).toBeTruthy();
    expect(vi.mocked(useMutationToast)).toHaveBeenLastCalledWith(expect.objectContaining({ status: "success" }), 4000);
    await waitFor(() => expect(successMessage?.isConnected).toBe(false), { timeout: 5000 });
    expect(within(getColumn("Pedido recibido")).queryByRole("link", { name: /^Equipo M11$/ })).toBeNull();
    expect(screen.getByTestId("board-announcement").textContent).toContain("quedó confirmado como Pagado");
  });

  it("replaces the board order with the canonical paid snapshot after a recoverable rejection", async () => {
    vi.mocked(confirmOrderPaymentAction).mockResolvedValue({
      status: "error",
      code: "already_paid",
      message: "El pedido ya está pagado.",
      toastId: "already-paid",
      reconciledOrder: { ...order, currentStageId: paidId, updatedAt: "2026-08-12T19:01:00.000Z", paymentConfirmedAt: "2026-08-12T19:01:00.000Z" },
    });
    render(<OrderBoard canConfirmPayment canCreateOrders={false} initialColumns={columns} />);

    choosePaid();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar cobro" }));

    await waitFor(() => expect(confirmOrderPaymentAction).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(within(getColumn("Pagado")).getByRole("link", { name: /^Equipo M11$/ })).toBeTruthy());
    expect(within(getColumn("Pedido recibido")).queryByRole("link", { name: /^Equipo M11$/ })).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("El pedido ya está pagado.");
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("does not offer Pagado as an Employee destination", () => {
    render(<OrderBoard canConfirmPayment={false} canDeliverPaidOrders={false} canCreateOrders={false} initialColumns={[{ ...columns[0], orders: [{ ...order, totalAmount: null }] }, columns[1], columns[2]]} />);

    fireEvent.click(within(getOrderCard()).getByText("Mostrar movimiento"));
    const trigger = screen.getByRole("combobox", { name: "Mover PED-000007 a" });
    fireEvent.click(trigger);

    expect(screen.queryByRole("option", { name: "Pagado" })).toBeNull();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    fireEvent.click(trigger);
    expect(within(getOrderCard()).getByRole("link", { hidden: true, name: /^Equipo M11$/ })).toBeTruthy();
    expect(confirmOrderPaymentAction).not.toHaveBeenCalled();
  });

  it("offers only Entregado for an authorized paid order", () => {
    const paidOrder = { ...order, currentStageId: paidId, paymentConfirmedAt: "2026-08-12T19:01:00.000Z" };
    render(<OrderBoard canConfirmPayment canDeliverPaidOrders canCreateOrders={false} initialColumns={[{ ...columns[0], orders: [] }, { ...columns[1], orders: [paidOrder] }, columns[2]]} />);

    fireEvent.click(within(getOrderCard()).getByText("Mostrar movimiento"));
    fireEvent.click(screen.getByRole("combobox", { name: "Mover PED-000007 a" }));

    expect(screen.getByRole("option", { name: "Entregado" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: "Pedido recibido" })).toBeNull();
    expect(screen.queryByRole("option", { name: "Pagado" })).toBeNull();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("does not offer or execute paid to Entregado for Employee", () => {
    const paidOrder = { ...order, currentStageId: paidId, paymentConfirmedAt: "2026-08-12T19:01:00.000Z" };
    render(<OrderBoard canConfirmPayment={false} canDeliverPaidOrders={false} canCreateOrders={false} initialColumns={[{ ...columns[0], orders: [] }, { ...columns[1], orders: [paidOrder] }, columns[2]]} />);

    expect(screen.queryByRole("combobox", { name: "Mover PED-000007 a" })).toBeNull();
    expect(screen.getByLabelText("No se puede arrastrar PED-000007").hasAttribute("disabled")).toBe(true);
    expect(moveOrderAction).not.toHaveBeenCalled();
  });

});

describe("order board payment reversal", () => {
  it("requires confirmation, keeps cancellation side-effect free, and blocks duplicate submits", async () => {
    vi.mocked(getOrderQuickViewAction).mockResolvedValue({ data: { ...order, orderType: "individual", description: null, stageName: "Pagado", stageCode: "paid", expectedUpdatedAt: "2026-08-12T19:01:00.000Z", canReversePayment: true, paymentId: "44444444-4444-4444-8444-444444444444", canEditDescription: false, canEditSensitive: true, lastMovement: null, comments: [
      { actor: "Último actor", body: "Comentario actual", occurredAt: "2026-08-12T19:01:00.000Z", id: "comment-1" },
      { actor: "Actor anterior", body: "Comentario anterior", occurredAt: "2026-08-11T19:01:00.000Z", id: "comment-2" },
    ] } });
    let resolveAction!: (value: Awaited<ReturnType<typeof reverseOrderPaymentAction>>) => void;
    vi.mocked(reverseOrderPaymentAction).mockReturnValue(new Promise((resolve) => { resolveAction = resolve; }));
    render(<OrderBoard canConfirmPayment canCreateOrders={false} initialColumns={[{ ...columns[0], orders: [] }, { ...columns[1], orders: [{ ...order, currentStageId: paidId, paymentConfirmedAt: "2026-08-12T19:01:00.000Z" }] }]} />);

    const quickViewTrigger = screen.getByRole("button", { name: "Vista rápida de PED-000007" });
    fireEvent.click(quickViewTrigger);
    await waitFor(() => expect(screen.getByRole("button", { name: "Revertir pago" })).toBeTruthy());
    const quickView = screen.getByRole("dialog", { name: "Vista rápida de PED-000007" });
    expect(quickView).toBeTruthy();
    expect(within(quickView).getByRole("heading", { name: "Equipo M11" }).tagName).toBe("H2");
    expect(within(quickView).getByText("SUP1")).toBeTruthy();
    expect(within(quickView).getByText("Último actor")).toBeTruthy();
    expect(within(quickView).getByText("Comentario actual")).toBeTruthy();
    expect(within(quickView).queryByText("Comentario anterior")).toBeNull();
    expect(within(quickView).getByRole("heading", { name: "Último comentario" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar vista rápida" }));
    await waitFor(() => expect(document.activeElement).toBe(quickViewTrigger));
    expect(screen.queryByRole("dialog", { name: "Vista rápida de PED-000007" })).toBeNull();

    fireEvent.click(quickViewTrigger);
    await waitFor(() => expect(screen.getByRole("button", { name: "Revertir pago" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Revertir pago" }));
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(reverseOrderPaymentAction).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Revertir pago" }));
    const dialog = screen.getByRole("alertdialog");
    const submit = within(dialog).getByRole("button", { name: "Revertir pago" });
    fireEvent.click(submit);
    fireEvent.click(submit);
    expect(reverseOrderPaymentAction).toHaveBeenCalledTimes(1);
    resolveAction({ status: "success", message: "ok", toastId: "ok", paymentId: "44444444-4444-4444-8444-444444444444", reconciledOrder: { ...order, currentStageId: receivedId } });
  });
});

describe("delivered order archive", () => {
  it("does not offer archiving from the board", () => {
    const deliveredOrder = { ...order, id: "66666666-6666-4666-8666-666666666666", customerName: "Entregado M16", currentStageId: deliveredId };
    const deliveredColumns = [
      { ...columns[0], orders: [] },
      columns[1],
      { id: deliveredId, code: "delivered", name: "Entregado", position: 2, orders: [deliveredOrder] },
    ];
    render(<OrderBoard canConfirmPayment={false} canCreateOrders={false} initialColumns={deliveredColumns} />);

    expect(screen.queryByRole("button", { name: "Archivar entregado" })).toBeNull();
    expect(within(getColumn("Entregado")).getByRole("link", { name: "Entregado M16" })).toBeTruthy();
  });
});

describe("order labels", () => {
  it("shows the quick view selector and persists an assigned label without a success notification", async () => {
    vi.mocked(getOrderQuickViewAction).mockResolvedValue({ data: { ...order, orderType: "individual", description: null, stageName: "Pedido recibido", stageCode: "received", expectedUpdatedAt: order.updatedAt, canReversePayment: false, paymentId: null, canEditDescription: false, canEditSensitive: false, lastMovement: null, comments: [] } });
    vi.mocked(setOrderLabelAction).mockResolvedValue({
      status: "success",
      message: "La etiqueta del pedido fue actualizada.",
      toastId: "label-success",
      updatedOrder: { label: "urgent", updatedAt: "2026-08-12T19:01:00.000Z" },
    });
    render(<OrderBoard canConfirmPayment={false} canCreateOrders={false} initialColumns={columns} />);

    fireEvent.click(screen.getByRole("button", { name: "Vista rápida de PED-000007" }));
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Etiqueta de PED-000007" })).toBeTruthy());
    expect(within(getOrderCard()).queryByRole("combobox", { name: "Etiqueta de PED-000007" })).toBeNull();
    fireEvent.click(screen.getByRole("combobox", { name: "Etiqueta de PED-000007" }));
    const quickView = screen.getByRole("dialog", { name: "Vista rápida de PED-000007" });
    expect(within(quickView).getByRole("option", { name: "Urgente" })).toBeTruthy();
    fireEvent.click(screen.getByRole("option", { name: "Urgente" }));

    await waitFor(() => expect(setOrderLabelAction).toHaveBeenCalledTimes(1));
    expect((vi.mocked(setOrderLabelAction).mock.calls[0]?.[1] as FormData).get("label")).toBe("urgent");
    expect((vi.mocked(setOrderLabelAction).mock.calls[0]?.[1] as FormData).get("idempotencyKey")).toBeNull();
    await waitFor(() => expect(screen.getByLabelText("Etiqueta Urgente")).toBeTruthy());
    expect(getOrderCard().querySelector("span.bg-error\\/20")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("filters the board by label without putting an assignment control on the card", () => {
    const urgentOrder = { ...order, id: "77777777-7777-4777-8777-777777777777", publicNumber: 8, customerName: "Urgente", label: "urgent" as const };
    render(<OrderBoard canConfirmPayment={false} canCreateOrders={false} initialColumns={[{ ...columns[0], orders: [order, urgentOrder] }, columns[1], columns[2]]} />);

    fireEvent.click(screen.getByText("Filtros", { exact: true }));
    fireEvent.click(screen.getByRole("combobox", { name: "Filtrar pedidos por etiqueta" }));
    fireEvent.click(screen.getByRole("option", { name: "Urgente" }));

    expect(screen.getByTestId("board-count").textContent).toContain("1 pedido en seguimiento");
    expect(screen.getByRole("link", { name: "Urgente" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Equipo M11" })).toBeNull();
    const urgentCard = screen.getByRole("button", { name: "Vista rápida de PED-000008" }).closest("article");
    expect(urgentCard).toBeInstanceOf(HTMLElement);
    expect(within(urgentCard as HTMLElement).queryByRole("combobox", { name: "Etiqueta de PED-000008" })).toBeNull();
  });

  it("filters the board by an inclusive delivery date range", () => {
    const laterOrder = { ...order, id: "88888888-8888-4888-8888-888888888888", publicNumber: 9, customerName: "Fecha posterior", promisedDeliveryDate: "2026-08-20" };
    render(<OrderBoard canConfirmPayment={false} canCreateOrders={false} initialColumns={[{ ...columns[0], orders: [order, laterOrder] }, columns[1], columns[2]]} />);

    fireEvent.click(screen.getByText("Filtros", { exact: true }));
    fireEvent.change(screen.getByLabelText("Desde"), { target: { value: "2026-08-14" } });
    fireEvent.change(screen.getByLabelText("Hasta"), { target: { value: "2026-08-20" } });

    expect(screen.getByTestId("board-count").textContent).toContain("1 pedido en seguimiento");
    expect(screen.getByRole("link", { name: "Fecha posterior" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Equipo M11" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    expect(screen.getByTestId("board-count").textContent).toContain("2 pedidos en seguimiento");
  });

  it("filters by fabric and only offers fabrics present in the filtered results", () => {
    const piqueOrder = { ...order, fabrics: [{ id: "fabric-pique", name: "Piqué" }] };
    const laterOrder = { ...order, id: "99999999-9999-4999-8999-999999999999", publicNumber: 9, customerName: "Lino", promisedDeliveryDate: "2026-08-20", fabrics: [{ id: "fabric-lino", name: "Lino" }] };
    render(<OrderBoard canConfirmPayment={false} canCreateOrders={false} initialColumns={[{ ...columns[0], orders: [piqueOrder, laterOrder] }, columns[1], columns[2]]} />);

    fireEvent.click(screen.getByText("Filtros", { exact: true }));
    fireEvent.change(screen.getByLabelText("Desde"), { target: { value: "2026-08-14" } });
    fireEvent.click(screen.getByRole("combobox", { name: "Filtrar pedidos por tela" }));

    expect(screen.getByRole("option", { name: "Lino" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: "Piqué" })).toBeNull();

    fireEvent.click(screen.getByRole("option", { name: "Lino" }));
    expect(screen.getByTestId("board-count").textContent).toContain("1 pedido en seguimiento");
    expect(screen.getByRole("link", { name: "Lino" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Equipo M11" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    expect(screen.getByTestId("board-count").textContent).toContain("2 pedidos en seguimiento");
  });

  it("closes the filter panel when clicking outside it", () => {
    render(<OrderBoard canConfirmPayment={false} canCreateOrders={false} initialColumns={columns} initialSearch="Equipo" />);
    const toggle = screen.getByRole("button", { name: /Filtros/ });
    const panel = document.getElementById("board-filters-panel");
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(panel?.getAttribute("aria-hidden")).toBe("false");

    fireEvent.pointerDown(document.body);

    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(panel?.getAttribute("aria-hidden")).toBe("true");
    expect(panel?.hasAttribute("inert")).toBe(true);
  });

  it("keeps the linked date bounds and labels on the shared delivery calendar fields", () => {
    render(<OrderBoard canConfirmPayment={false} canCreateOrders={false} initialColumns={columns} />);

    fireEvent.click(screen.getByText("Filtros", { exact: true }));
    fireEvent.change(screen.getByLabelText("Desde"), { target: { value: "2026-08-14" } });
    fireEvent.change(screen.getByLabelText("Hasta"), { target: { value: "2026-08-20" } });

    const from = screen.getByLabelText("Desde") as HTMLInputElement;
    const to = screen.getByLabelText("Hasta") as HTMLInputElement;
    expect(from.id).toBe("delivery-from");
    expect(from.max).toBe("2026-08-20");
    expect(to.id).toBe("delivery-to");
    expect(to.min).toBe("2026-08-14");
    expect(from.getAttribute("name")).toBeNull();
    expect(to.getAttribute("name")).toBeNull();
  });
});
