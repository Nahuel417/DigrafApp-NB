import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";

import { sortBoardOrders, sortPaidBoardOrders } from "./board-state";
import type { OrderLabel } from "./schemas";

export type BoardStage = {
  id: string;
  code: string;
  name: string;
  position: number;
};

export type BoardFabric = {
  id: string;
  name: string;
};

export type BoardOrder = {
  id: string;
  publicNumber: number;
  customerName: string | null;
  teamName: string | null;
  quantity: number;
  label: OrderLabel | null;
  productName?: string | null;
  specialProductTypes?: ("bag" | "flag")[];
  fabrics?: BoardFabric[];
  promisedDeliveryDate: string;
  currentStageId: string;
  updatedAt: string;
  primaryDesignImage: { updatedAt: string } | null;
  totalAmount: number | null;
  paymentConfirmedAt: string | null;
};

export type BoardColumn = BoardStage & {
  orders: BoardOrder[];
};

export type OrderBoard = {
  columns: BoardColumn[];
};

export function buildBoardColumns(stages: BoardStage[], orders: BoardOrder[]): BoardColumn[] {
  const columns = stages
    .toSorted((left, right) => left.position - right.position)
    .map((stage) => ({ ...stage, orders: [] as BoardOrder[] }));
  const columnsByStage = new Map(columns.map((column) => [column.id, column]));
  const orderIds = new Set<string>();

  for (const order of orders) {
    if (orderIds.has(order.id)) throw new Error("El tablero recibió un pedido duplicado.");
    orderIds.add(order.id);

    const column = columnsByStage.get(order.currentStageId);
    if (!column) throw new Error("El pedido pertenece a una etapa que no está disponible.");
    column.orders.push(order);
  }

  for (const column of columns) {
    column.orders = column.code === "paid" ? sortPaidBoardOrders(column.orders) : sortBoardOrders(column.orders);
  }

  return columns;
}

type BoardRpcRow = Database["public"]["Functions"]["get_order_board"]["Returns"][number];

function mapBoardRpcRow(order: BoardRpcRow, specialProductTypes: ("bag" | "flag")[] = [], fabrics: BoardFabric[] = []): BoardOrder {
  return {
    id: order.id,
    publicNumber: order.public_number,
    customerName: order.customer_name,
    teamName: order.team_name,
    quantity: order.quantity,
    label: order.label,
    productName: order.product_name,
    specialProductTypes,
    fabrics,
    promisedDeliveryDate: order.promised_delivery_date,
    currentStageId: order.current_stage_id,
    updatedAt: order.updated_at,
    primaryDesignImage: order.image_updated_at ? { updatedAt: order.image_updated_at } : null,
    totalAmount: order.total_amount,
    paymentConfirmedAt: order.payment_confirmed_at,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Reads the fabric snapshot stored with each line: the classic fabric catalog
 * and catalog options named "Tela"/"Fabric", matching the metrics definition.
 */
export function fabricsFromConfiguration(configuration: unknown): BoardFabric[] {
  if (!isRecord(configuration)) return [];
  const fabrics = new Map<string, string>();

  function addFabric(id: unknown, name: unknown) {
    if (typeof id === "string" && typeof name === "string" && name.trim()) fabrics.set(id, name.trim());
  }

  const legacy = isRecord(configuration.legacy_options) ? configuration.legacy_options.fabric : null;
  if (isRecord(legacy)) addFabric(legacy.id, legacy.name);

  const optionLists = [
    configuration.options,
    isRecord(configuration.upper) ? configuration.upper.options : null,
    isRecord(configuration.lower) ? configuration.lower.options : null,
  ];
  for (const optionList of optionLists) {
    if (!Array.isArray(optionList)) continue;
    for (const option of optionList) {
      if (!isRecord(option) || typeof option.option_name !== "string") continue;
      const optionName = option.option_name.trim().toLowerCase();
      if (optionName !== "tela" && optionName !== "fabric" || !Array.isArray(option.values)) continue;
      for (const value of option.values) {
        if (isRecord(value)) addFabric(value.value_id, value.value);
      }
    }
  }

  return [...fabrics].map(([id, name]) => ({ id, name })).sort((left, right) => left.name.localeCompare(right.name, "es"));
}

type OrderLineMetadata = {
  specialProductTypes: Map<string, ("bag" | "flag")[]>;
  fabrics: Map<string, BoardFabric[]>;
};

async function getOrderLineMetadata(supabase: Awaited<ReturnType<typeof createClient>>, orderIds: string[]): Promise<OrderLineMetadata> {
  const metadata: OrderLineMetadata = { specialProductTypes: new Map(), fabrics: new Map() };
  if (!orderIds.length) return metadata;
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase.from("order_lines").select("order_id, line_type, configuration")
      .in("order_id", orderIds).order("id").range(offset, offset + 999);
    if (error) throw new Error("No se pudieron cargar los renglones del tablero.");
    for (const line of data ?? []) {
      if (line.line_type === "bag" || line.line_type === "flag") {
        const existing = metadata.specialProductTypes.get(line.order_id) ?? [];
        if (!existing.includes(line.line_type)) metadata.specialProductTypes.set(line.order_id, [...existing, line.line_type].sort());
      }
      const existingFabrics = metadata.fabrics.get(line.order_id) ?? [];
      for (const fabric of fabricsFromConfiguration(line.configuration)) {
        if (!existingFabrics.some((item) => item.id === fabric.id)) existingFabrics.push(fabric);
      }
      if (existingFabrics.length) metadata.fabrics.set(line.order_id, existingFabrics.toSorted((left, right) => left.name.localeCompare(right.name, "es")));
    }
    if (!data || data.length < 1000) return metadata;
  }
}

export async function getOrderBoard(search = ""): Promise<OrderBoard> {
  const supabase = await createClient();
  const [stagesResult, ordersResult] = await Promise.all([
    supabase.from("workflow_stages").select("id, code, name, position").eq("is_active", true).order("position"),
    supabase.rpc("get_order_board", { p_search: search }),
  ]);

  if (stagesResult.error || ordersResult.error) throw new Error("No se pudo cargar el tablero de pedidos.");

  const stages = stagesResult.data as BoardStage[];
  const boardRows: BoardRpcRow[] = ordersResult.data;
  const metadata = await getOrderLineMetadata(supabase, boardRows.map((order) => order.id));
  const orders = boardRows.map((order) => mapBoardRpcRow(order, metadata.specialProductTypes.get(order.id), metadata.fabrics.get(order.id)));

  return { columns: buildBoardColumns(stages, orders) };
}

export async function getOrderBoardSnapshot(orderId: string): Promise<BoardOrder | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_order_board_snapshot", { p_order_id: orderId });
  if (error) throw new Error("No se pudo cargar el pedido del tablero.");
  const order = data[0];
  if (!order) return null;
  const metadata = await getOrderLineMetadata(supabase, [order.id]);
  return mapBoardRpcRow(order, metadata.specialProductTypes.get(order.id), metadata.fabrics.get(order.id));
}

export type OrderMovementSnapshot = Pick<BoardOrder, "currentStageId" | "updatedAt">;

export async function getOrderMovementSnapshot(orderId: string): Promise<OrderMovementSnapshot | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("orders")
    .select("current_stage_id, updated_at")
    .eq("id", orderId)
    .maybeSingle();

  if (error || !data) return null;
  if (data.current_stage_id === null) return null;
  return { currentStageId: data.current_stage_id, updatedAt: data.updated_at };
}
