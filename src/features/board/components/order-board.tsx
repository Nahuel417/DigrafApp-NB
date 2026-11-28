'use client';

import {
    DndContext,
    DragOverlay,
    KeyboardSensor,
    PointerSensor,
    closestCenter,
    pointerWithin,
    useDraggable,
    useDroppable,
    useSensor,
    useSensors,
    type Announcements,
    type DragCancelEvent,
    type DragEndEvent,
    type DragOverEvent,
    type DragStartEvent,
    type CollisionDetection,
} from '@dnd-kit/core';
import { AlertCircle, ArrowRight, ArrowUpRight, CalendarDays, ChevronDown, CircleCheck, Eye, FileText, Filter, Flag, GripVertical, Package, PackageOpen, Shirt, ShoppingBag, Tag } from 'lucide-react';
import { createPortal } from 'react-dom';
import { memo, startTransition, useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldLabel } from '@/components/ui/field';
import { DatePickerField } from '@/components/ui/date-picker-field';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { formatArs } from '@/lib/money/decimal';
import { archiveDeliveredOrderAction, cancelOrderAction } from '@/features/orders/cancellation-actions';

import {
    confirmOrderPaymentAction,
    getOrderQuickViewAction,
    moveOrderAction,
    reconcileOrderLabelAction,
    reconcileOrderAction,
    type ConfirmOrderPaymentActionState,
    type MoveOrderActionState,
    type OrderQuickView,
    setOrderLabelAction,
    type SetOrderLabelActionState,
} from '../actions';
import { moveBoardOrder, replaceBoardOrder } from '../board-state';
import { orderLabelAccentClassName, orderLabelCardClassName, orderLabelClassName, orderLabelName, orderLabelOptions, orderLabelReferenceOptions } from '../labels';
import type { BoardColumn, BoardOrder } from '../queries';
import type { OrderLabel } from '../schemas';
import { BoardBulkActions } from './board-bulk-actions';
import type { BoardBulkActionResult, BoardBulkLifecycleAction } from './board-bulk-actions';
import { OrderDesignThumbnail } from './order-design-thumbnail';
import { OrderQuickView as OrderQuickViewPanel } from './order-quick-view';

type MoveSource = Pick<BoardOrder, 'id' | 'currentStageId' | 'updatedAt'>;
type MovementMethod = 'selector' | 'dnd';
type QuickViewData = OrderQuickView & Pick<BoardOrder, 'label' | 'primaryDesignImage' | 'productName'>;
type PaymentRequest = { order: BoardOrder; source: MoveSource; method: MovementMethod };
type LabelFilter = OrderLabel | 'all' | 'none';
type StageOption = Pick<BoardColumn, 'id' | 'code' | 'name'>;
const SUCCESS_FEEDBACK_DURATION = 4000;
const ALL_FABRICS = 'all';
const selectContentMotionClass = 'duration-150 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 motion-reduce:animate-none';

function matchesBoardFilters(order: BoardOrder, labelFilter: LabelFilter, deliveryFrom: string, deliveryTo: string, fabricFilter: string) {
    const matchesLabel = labelFilter === 'all' || (labelFilter === 'none' ? order.label === null : order.label === labelFilter);
    const hasInvalidDeliveryRange = Boolean(deliveryFrom && deliveryTo && deliveryFrom > deliveryTo);
    const matchesDelivery = hasInvalidDeliveryRange || (!deliveryFrom || order.promisedDeliveryDate >= deliveryFrom) && (!deliveryTo || order.promisedDeliveryDate <= deliveryTo);
    const matchesFabric = fabricFilter === ALL_FABRICS || (order.fabrics ?? []).some((fabric) => fabric.id === fabricFilter);
    return matchesLabel && matchesDelivery && matchesFabric;
}

function OrderLabelBadge({ label }: { label: OrderLabel | null }) {
    if (!label) return null;

    return (
        <span
            aria-label={`Etiqueta ${orderLabelName(label)}`}
            className={`inline-flex items-center rounded-full border px-1.5 py-0.5 text-[9px] font-semibold leading-none ${orderLabelClassName(label)}`}>
            {orderLabelName(label)}
        </span>
    );
}

const collisionDetectionStrategy: CollisionDetection = (args) => {
    const pointerCollisions = pointerWithin(args);
    return pointerCollisions.length > 0 ? pointerCollisions : closestCenter(args);
};

function orderId(publicNumber: number) {
    return `PED-${String(publicNumber).padStart(6, '0')}`;
}

function formatBoardDate(value: string) {
    const [year, month, day] = value.split('-');
    return `${day} - ${month} - ${year}`;
}

function orderDetailPath(orderId: string) {
    return `/orders/${orderId}`;
}

const OrderSummary = memo(function OrderSummary({ order, showThumbnail }: { order: BoardOrder; showThumbnail?: boolean }) {
    return (
        <>
            <div className="flex items-start gap-3">
                {showThumbnail ? (
                    <OrderDesignThumbnail
                        alt={`Diseño de ${order.customerName}`}
                        className="size-9 shrink-0 rounded-lg [&>span]:sr-only [&>svg]:size-3.5"
                        imageUpdatedAt={order.primaryDesignImage?.updatedAt ?? null}
                        key={order.primaryDesignImage?.updatedAt ?? 'empty'}
                        orderId={order.id}
                    />
                ) : null}
                <div className="min-w-0 flex-1 pr-8">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <p className="font-mono text-[11px] tracking-data text-muted-foreground">{orderId(order.publicNumber)}</p>
                        <OrderLabelBadge label={order.label} />
                    </div>
                    <h3 className="mt-0.5 flex min-w-0 items-center gap-1 text-xs font-medium leading-snug">
                        <FileText aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
                        <a
                            className="min-w-0 truncate transition-colors duration-150 hover:text-primary focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 motion-reduce:transition-none"
                            href={orderDetailPath(order.id)}
                            onPointerDown={(event) => event.stopPropagation()}>
                            {order.customerName ?? 'Cliente histórico'}
                        </a>
                        <ArrowUpRight
                            aria-hidden="true"
                            className="size-3.5 shrink-0 text-primary opacity-0 transition-opacity duration-150 group-hover:opacity-100 motion-reduce:transition-none"
                        />
                    </h3>
                    <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{order.teamName ?? 'Equipo sin completar'}</p>
                </div>
            </div>
            {order.specialProductTypes?.length ? <div className="mt-2 flex flex-wrap gap-1.5">
                {order.specialProductTypes.includes('bag') ? <Badge aria-label="Contiene bolsos" className="gap-1.5 border-primary bg-primary px-2 py-1 text-[10px] font-semibold text-primary-foreground" variant="outline"><ShoppingBag aria-hidden="true" className="size-3 shrink-0" />Bolso</Badge> : null}
                {order.specialProductTypes.includes('flag') ? <Badge aria-label="Contiene banderas" className="gap-1.5 border-info-foreground/25 bg-info px-2 py-1 text-[10px] font-semibold text-info-foreground" variant="outline"><Flag aria-hidden="true" className="size-3 shrink-0" />Bandera</Badge> : null}
            </div> : null}
            <dl className="mt-2 flex flex-wrap gap-1 text-[10px] text-muted-foreground">
                <div className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-muted px-2 py-0.5">
                    <Package aria-hidden="true" className="size-3" />
                    <dt className="sr-only">Cantidad</dt>
                    <dd className="font-mono tabular-nums">{order.quantity} u.</dd>
                </div>
                <div className="inline-flex min-w-0 items-center gap-1 rounded-full border border-border bg-surface-muted px-2 py-0.5">
                    <Shirt aria-hidden="true" className="size-3 shrink-0" />
                    <dt className="sr-only">Producto</dt>
                    <dd className="max-w-[9rem] truncate">{order.productName ?? 'Sin producto'}</dd>
                </div>
                <div className="inline-flex items-center gap-2 rounded-full border border-warning-foreground/40 bg-warning px-2 py-0.5 text-warning-foreground">
                    <dt className="flex items-center gap-1 text-[10px] font-semibold">
                        <CalendarDays aria-hidden="true" className="size-3" />
                        Entrega prometida
                    </dt>
                    <dd className="font-mono text-[10px] font-semibold tracking-data tabular-nums">{formatBoardDate(order.promisedDeliveryDate)}</dd>
                </div>
            </dl>
        </>
    );
});

const MoveOrderSelector = memo(function MoveOrderSelector({
    availableDestinations,
    movementLocked,
    isPending,
    onMove,
    order,
}: {
    availableDestinations: StageOption[];
    movementLocked: boolean;
    isPending: boolean;
    onMove: (source: MoveSource, targetStageId: string, method: MovementMethod) => void;
    order: BoardOrder;
}) {
    const [destination, setDestination] = useState('');
    const selectId = `move-order-${order.id}`;
    if (movementLocked) {
        return <p className="mt-4 border-t border-border pt-4 text-xs leading-5 text-muted-foreground">Los movimientos desde Pagado no están disponibles para este rol.</p>;
    }

    return (
        <details className="group/move mt-2 border-t border-border pt-1.5">
            <summary className="flex min-h-5 cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-1.5 text-[10px] text-muted-foreground outline-none transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 [&::-webkit-details-marker]:hidden">
                <span>Mostrar movimiento</span>
                <ChevronDown aria-hidden="true" className="size-3.5 transition-transform duration-150 group-open/move:rotate-180 motion-reduce:transition-none" />
            </summary>
            <form
                className="mt-2 border-t border-border pt-2"
                noValidate
                onPointerDown={(event) => event.stopPropagation()}
                onSubmit={(event) => {
                    event.preventDefault();
                    if (!destination || isPending) return;
                    onMove({ id: order.id, currentStageId: order.currentStageId, updatedAt: order.updatedAt }, destination, 'selector');
                }}>
                <Field className="gap-2">
                    <FieldLabel className="text-[10px]" htmlFor={selectId}>
                        Mover {orderId(order.publicNumber)} a
                    </FieldLabel>
                    <Select disabled={isPending} name="toStageId" onValueChange={setDestination} value={destination}>
                        <SelectTrigger className="h-8 rounded-lg px-2.5 py-1 text-xs shadow-none [&>svg]:size-3.5" data-move-selector={order.id} id={selectId}>
                            <SelectValue placeholder="Elegí una etapa" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectGroup>
                                {availableDestinations.map((column) => (
                                    <SelectItem key={column.id} value={column.id}>
                                        {column.name}
                                    </SelectItem>
                                ))}
                            </SelectGroup>
                        </SelectContent>
                    </Select>
                </Field>
                <Button className="mt-2 h-8 w-full px-3 py-1 text-xs shadow-none [&_svg]:size-3.5" disabled={!destination || isPending} type="submit" variant="outline">
                    <ArrowRight aria-hidden="true" />
                    {isPending ? 'Moviendo...' : 'Mover pedido'}
                </Button>
            </form>
        </details>
    );
});

function DraggableOrderCardContent({
    availableDestinations,
    attributes,
    dragDisabled,
    isDragging,
    listeners,
    movementLocked,
    isPending,
    canManageOrderLifecycle,
    isSelected,
    onSelectionChange,
    selectionDisabled,
    onMove,
    onQuickView,
    order,
    setActivatorNodeRef,
    setNodeRef,
}: {
    availableDestinations: StageOption[];
    attributes: ReturnType<typeof useDraggable>['attributes'];
    dragDisabled: boolean;
    isDragging: boolean;
    listeners: ReturnType<typeof useDraggable>['listeners'];
    movementLocked: boolean;
    isPending: boolean;
    canManageOrderLifecycle: boolean;
    isSelected: boolean;
    onSelectionChange: (orderId: string, selected: boolean) => void;
    selectionDisabled: boolean;
    onMove: (source: MoveSource, targetStageId: string, method: MovementMethod) => void;
    onQuickView: (orderId: string, trigger: HTMLButtonElement) => void;
    order: BoardOrder;
    setActivatorNodeRef: (element: HTMLElement | null) => void;
    setNodeRef: (element: HTMLElement | null) => void;
}) {
    return (
        <article
            {...listeners}
            aria-busy={isPending || undefined}
            className={`group relative overflow-hidden rounded-xl border border-border p-2.5 shadow-xs transition-[border-color,opacity,box-shadow,transform] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-sm motion-reduce:transform-none motion-reduce:transition-none ${orderLabelCardClassName(order.label)} ${isDragging ? 'opacity-40' : 'opacity-100'}`}
            data-order-id={order.id}
            ref={setNodeRef}>
            {order.label ? <span aria-hidden="true" className={`pointer-events-none absolute inset-x-0 top-0 z-10 h-1.5 rounded-t-xl ${orderLabelAccentClassName(order.label)}`} /> : null}
            <div className="relative">
                <div className="flex min-w-0 flex-1 items-start gap-2">
                    {canManageOrderLifecycle ? (
                        <Checkbox
                            aria-label={`Seleccionar ${orderId(order.publicNumber)}`}
                            checked={isSelected}
                            className="mt-1"
                            data-no-drag="true"
                            disabled={selectionDisabled}
                            onCheckedChange={(checked) => onSelectionChange(order.id, checked === true)}
                            onClick={(event) => event.stopPropagation()}
                            onPointerDown={(event) => event.stopPropagation()}
                        />
                    ) : null}
                    <div className="min-w-0 flex-1">
                        <OrderSummary order={order} showThumbnail />
                    </div>
                </div>
                <div className="absolute right-0 top-0 flex shrink-0 gap-1">
                    <Button
                        {...attributes}
                        aria-label={dragDisabled ? `No se puede arrastrar ${orderId(order.publicNumber)}` : `Arrastrar ${orderId(order.publicNumber)}`}
                        aria-pressed={isDragging}
                        className="hidden size-7 touch-none cursor-grab text-muted-foreground transition-[background-color,color,opacity] duration-200 ease-out active:cursor-grabbing forced-colors:outline forced-colors:outline-2 forced-colors:outline-transparent lg:inline-flex lg:opacity-0 lg:group-hover:opacity-100 lg:focus-visible:opacity-100 [&_svg]:size-3.5"
                        data-drag-handle={order.id}
                        disabled={dragDisabled}
                        ref={setActivatorNodeRef}
                        size="icon"
                        title={dragDisabled ? 'Movimiento no disponible' : 'Arrastrar pedido'}
                        type="button"
                        variant="ghost">
                        <GripVertical aria-hidden="true" />
                    </Button>
                </div>
            </div>
            <Button
                aria-label={`Vista rápida de ${orderId(order.publicNumber)}`}
                className="mt-2 h-6 w-full rounded-xl border border-border bg-surface-muted px-2 py-1 text-[10px] font-normal text-muted-foreground shadow-none hover:border-primary/40 hover:bg-primary/10 hover:text-primary [&_svg]:size-3"
                data-no-drag="true"
                onClick={(event) => onQuickView(order.id, event.currentTarget)}
                onPointerDown={(event) => event.stopPropagation()}
                type="button"
                variant="ghost">
                <Eye data-icon="inline-start" />
                Vista rápida
            </Button>
            <MoveOrderSelector availableDestinations={availableDestinations} isPending={isPending} movementLocked={movementLocked} onMove={onMove} order={order} />
        </article>
    );
}

function DraggableOrderCard({ order, paidStageId, availableDestinations, disableDragOnMobile, ...props }: Omit<React.ComponentProps<typeof DraggableOrderCardContent>, 'availableDestinations' | 'attributes' | 'dragDisabled' | 'isDragging' | 'listeners' | 'movementLocked' | 'setActivatorNodeRef' | 'setNodeRef'> & { canConfirmPayment: boolean; canDeliverPaidOrders?: boolean; paidStageId?: string; availableDestinations: StageOption[]; disableDragOnMobile: boolean }) {
    const dragDisabled = disableDragOnMobile || props.isPending || (order.currentStageId === paidStageId && !props.canDeliverPaidOrders);
    const { attributes, isDragging, listeners, setActivatorNodeRef, setNodeRef } = useDraggable({
        id: order.id,
        disabled: dragDisabled,
        data: { currentStageId: order.currentStageId },
    });
    return <DraggableOrderCardContent {...props} attributes={attributes} availableDestinations={availableDestinations} dragDisabled={dragDisabled} isDragging={isDragging} listeners={listeners} movementLocked={order.currentStageId === paidStageId && !props.canDeliverPaidOrders} order={order} setActivatorNodeRef={setActivatorNodeRef} setNodeRef={setNodeRef} />;
}

function BoardColumnView({
    activeOrder,
    canConfirmPayment,
    canDeliverPaidOrders,
    children,
    column,
    paidStageId,
}: {
    activeOrder: BoardOrder | null;
    canConfirmPayment: boolean;
    canDeliverPaidOrders?: boolean;
    children: React.ReactNode;
    column: BoardColumn;
    paidStageId?: string;
}) {
    const { isOver, setNodeRef } = useDroppable({
        disabled: (!canConfirmPayment && column.id === paidStageId) || (!canDeliverPaidOrders && activeOrder?.currentStageId === paidStageId),
        id: column.id,
        data: { code: column.code },
    });
    const isCurrentStage = activeOrder?.currentStageId === column.id;
    const isMovingFromPaid = Boolean(activeOrder && activeOrder.currentStageId === paidStageId);
    const isPaidTarget = Boolean(activeOrder && column.id === paidStageId && activeOrder.currentStageId !== paidStageId);
    const isPaymentTarget = Boolean(canConfirmPayment && isPaidTarget);
    const isDeliverPaidTarget = Boolean(activeOrder && isMovingFromPaid && column.code === 'delivered');
    const isValidTarget = Boolean(activeOrder && !isCurrentStage && (isDeliverPaidTarget ? canDeliverPaidOrders : !isMovingFromPaid && (!isPaidTarget || canConfirmPayment)));
    const targetLabel = !activeOrder
        ? null
        : isMovingFromPaid && !isDeliverPaidTarget
          ? 'Destino no disponible'
          : isPaidTarget && !canConfirmPayment
            ? 'Destino no disponible'
            : isPaymentTarget
              ? 'Confirmar cobro'
              : isCurrentStage
                ? 'Etapa actual'
                : 'Destino disponible';

    return (
        <section
            aria-labelledby={`stage-${column.id}`}
            className={`min-w-0 rounded-2xl border bg-surface-muted transition-[border-color,box-shadow] duration-150 motion-reduce:transition-none forced-colors:outline forced-colors:outline-2 forced-colors:outline-transparent lg:min-h-full ${
                isOver && isValidTarget
                    ? 'border-primary shadow-sm outline outline-2 outline-primary outline-offset-2'
                    : isOver && !isValidTarget
                      ? 'border-error outline outline-2 outline-error outline-offset-2'
                      : 'border-border'
            }`}
            data-drop-stage={column.code}
            data-drop-valid={isValidTarget ? 'true' : 'false'}
            id={`stage-panel-${column.id}`}
            ref={setNodeRef}>
            <header className="flex items-center justify-between gap-3 px-4 py-3.5 lg:sticky lg:top-0 lg:z-10 lg:rounded-t-2xl lg:bg-surface-muted">
                <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-2">
                        <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-primary" />
                        <h2 className="truncate text-sm font-medium" id={`stage-${column.id}`}>
                            {column.name}
                        </h2>
                    </div>
                    {targetLabel ? <p className={`mt-1 text-xs ${isValidTarget ? 'text-primary' : 'text-muted-foreground'}`}>{targetLabel}</p> : null}
                </div>
                <span className="rounded-full bg-card px-2 py-0.5 font-mono text-[11px] tabular-nums text-muted-foreground" data-stage-count={column.code}>
                    {column.orders.length}
                </span>
            </header>
            <div className="flex min-h-28 flex-col gap-3 p-3">
                {column.orders.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-xs text-muted-foreground">Sin pedidos en esta etapa</p>
                ) : null}
                {children}
            </div>
        </section>
    );
}

export function OrderBoard({
    canConfirmPayment,
    canDeliverPaidOrders = false,
    canCreateOrders,
    canManageOrderLifecycle = false,
    initialColumns,
    initialSearch = '',
}: {
    canConfirmPayment: boolean;
    canDeliverPaidOrders?: boolean;
    canCreateOrders: boolean;
    canManageOrderLifecycle?: boolean;
    initialColumns: BoardColumn[];
    initialSearch?: string;
}) {
    const [columns, setColumns] = useState(initialColumns);
    const [stageMetadata] = useState(() => initialColumns.map(({ id, code, name, position }) => ({ id, code, name, position })));
    const [mobileStageId, setMobileStageId] = useState(() => initialColumns[0]?.id ?? '');
    const [pendingOrderIds, setPendingOrderIds] = useState<Set<string>>(() => new Set());
    const [selectedOrderIds, setSelectedOrderIds] = useState<Set<string>>(() => new Set());
    const [isBulkActionPending, setIsBulkActionPending] = useState(false);
    const [bulkActionResults, setBulkActionResults] = useState<BoardBulkActionResult[]>([]);
    const [isMobileBoard, setIsMobileBoard] = useState(false);
    const [activeDragId, setActiveDragId] = useState<string | null>(null);
    const [dragPreviewAnchor, setDragPreviewAnchor] = useState<{ x: number; y: number } | null>(null);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [announcement, setAnnouncement] = useState('Tablero listo para mover pedidos.');
    const [mutationState, setMutationState] = useState<MoveOrderActionState | ConfirmOrderPaymentActionState | SetOrderLabelActionState>({});
    const [paymentRequest, setPaymentRequest] = useState<PaymentRequest | null>(null);
    const [quickView, setQuickView] = useState<QuickViewData | null>(null);
    const [quickViewError, setQuickViewError] = useState<string | null>(null);
    const [labelFilter, setLabelFilter] = useState<LabelFilter>('all');
    const [deliveryFrom, setDeliveryFrom] = useState('');
    const [deliveryTo, setDeliveryTo] = useState('');
    const [fabricFilter, setFabricFilter] = useState(ALL_FABRICS);
    const [filtersOpen, setFiltersOpen] = useState(Boolean(initialSearch));
    const filtersRef = useRef<HTMLDivElement>(null);
    const [isQuickViewPending, startQuickViewTransition] = useTransition();
    const quickViewTriggerRef = useRef<HTMLButtonElement | null>(null);
    const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }), useSensor(KeyboardSensor));
    const ordersById = useMemo(() => new Map(columns.flatMap((column) => column.orders).map((order) => [order.id, order])), [columns]);
    const stagesById = useMemo(() => new Map(stageMetadata.map((stage) => [stage.id, stage])), [stageMetadata]);
    const stageOptions = useMemo(() => stageMetadata.map(({ id, code, name }) => ({ id, code, name })), [stageMetadata]);
    const stageNames = useMemo(() => Object.fromEntries(stageMetadata.map((stage) => [stage.id, stage.name])), [stageMetadata]);
    const activeOrder = activeDragId ? (ordersById.get(activeDragId) ?? null) : null;
    const paidStageId = useMemo(() => stageMetadata.find((stage) => stage.code === 'paid')?.id, [stageMetadata]);
    const stageDestinationsByStage = useMemo(() => new Map(stageMetadata.map((column) => [
        column.id,
        column.id === paidStageId
            ? stageOptions.filter((stage) => stage.code === 'delivered')
            : stageOptions.filter((stage) => stage.id !== column.id && (canConfirmPayment || stage.code !== 'paid')),
    ])), [canConfirmPayment, paidStageId, stageMetadata, stageOptions]);
    const selectedMobileStageId = columns.some((column) => column.id === mobileStageId) ? mobileStageId : (columns[0]?.id ?? '');
    useMutationToast(mutationState, SUCCESS_FEEDBACK_DURATION);

    useEffect(() => {
        if (!mutationState.toastId || (mutationState.status !== 'success' && bulkActionResults.length === 0)) return;
        const toastId = mutationState.toastId;
        const timeout = window.setTimeout(() => {
            setMutationState((current) => current.toastId === toastId ? {} : current);
            setBulkActionResults([]);
        }, SUCCESS_FEEDBACK_DURATION);
        return () => window.clearTimeout(timeout);
    }, [mutationState.status, mutationState.toastId, bulkActionResults.length]);

    useEffect(() => {
        if (typeof window === 'undefined' || !window.matchMedia) return;
        const mediaQuery = window.matchMedia('(max-width: 1023px)');
        const updateMobileState = () => setIsMobileBoard(mediaQuery.matches);
        updateMobileState();
        mediaQuery.addEventListener('change', updateMobileState);
        return () => mediaQuery.removeEventListener('change', updateMobileState);
    }, []);

    useEffect(() => {
        if (!filtersOpen) return;
        function closeOnOutsidePointer(event: PointerEvent) {
            const target = event.target;
            if (!(target instanceof Node) || filtersRef.current?.contains(target)) return;
            if (target instanceof Element && target.closest("[data-radix-popper-content-wrapper]")) return;
            setFiltersOpen(false);
        }
        document.addEventListener("pointerdown", closeOnOutsidePointer);
        return () => document.removeEventListener("pointerdown", closeOnOutsidePointer);
    }, [filtersOpen]);

    const stageName = useCallback((stageId: string) => stagesById.get(stageId)?.name ?? 'la etapa seleccionada', [stagesById]);

    function findOrder(orderIdValue: string) {
        return ordersById.get(orderIdValue);
    }

    function handleMobileStageKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
        if (!columns.length) return;
        let nextIndex: number | null = null;
        if (event.key === 'ArrowRight') nextIndex = (index + 1) % columns.length;
        if (event.key === 'ArrowLeft') nextIndex = (index - 1 + columns.length) % columns.length;
        if (event.key === 'Home') nextIndex = 0;
        if (event.key === 'End') nextIndex = columns.length - 1;
        if (nextIndex === null) return;

        event.preventDefault();
        const nextColumn = columns[nextIndex];
        setMobileStageId(nextColumn.id);
        document.getElementById(`mobile-stage-tab-${nextColumn.id}`)?.focus();
    }

    const focusOrderControl = useCallback((orderIdValue: string, method: MovementMethod) => {
        window.requestAnimationFrame(() => {
            window.requestAnimationFrame(() => {
                const attribute = method === 'dnd' ? 'data-drag-handle' : 'data-move-selector';
                document.querySelector<HTMLElement>(`[${attribute}="${orderIdValue}"]`)?.focus();
            });
        });
    }, []);

    const clearPending = useCallback((orderIdValue: string) => {
        setPendingOrderIds((current) => {
            const next = new Set(current);
            next.delete(orderIdValue);
            return next;
        });
    }, []);

    const openQuickView = useCallback((orderIdValue: string, trigger: HTMLButtonElement) => {
        quickViewTriggerRef.current = trigger;
        setQuickViewError(null);
        const boardOrder = ordersById.get(orderIdValue);
        startQuickViewTransition(async () => {
            const result = await getOrderQuickViewAction(orderIdValue);
            if (result.data) {
                setQuickView({
                    ...result.data,
                    label: boardOrder?.label ?? null,
                    primaryDesignImage: boardOrder?.primaryDesignImage ?? null,
                    productName: boardOrder?.productName ?? null,
                });
            } else setQuickViewError(result.message ?? 'No se pudo cargar la vista rápida.');
        });
    }, [ordersById, startQuickViewTransition]);

    function closeQuickView() {
        setQuickView(null);
        window.requestAnimationFrame(() => quickViewTriggerRef.current?.focus());
    }

    function clearFilters() {
        applyBoardFilters('all', '', '', ALL_FABRICS);
        if (initialSearch.trim()) window.location.assign('/orders');
    }

    function applyBoardFilters(nextLabelFilter: LabelFilter, nextDeliveryFrom: string, nextDeliveryTo: string, nextFabricFilter: string) {
        const nextVisibleOrderIds = new Set(columns.flatMap((column) => column.orders
            .filter((order) => matchesBoardFilters(order, nextLabelFilter, nextDeliveryFrom, nextDeliveryTo, nextFabricFilter))
            .map((order) => order.id)));
        setSelectedOrderIds((current) => {
            const next = new Set([...current].filter((orderIdValue) => nextVisibleOrderIds.has(orderIdValue)));
            return next.size === current.size ? current : next;
        });
        setDeliveryFrom(nextDeliveryFrom);
        setDeliveryTo(nextDeliveryTo);
        setLabelFilter(nextLabelFilter);
        setFabricFilter(nextFabricFilter);
    }

    function handleDeliveryFromChange(value: string) {
        applyBoardFilters(labelFilter, value, deliveryTo, fabricFilter);
    }

    function handleDeliveryToChange(value: string) {
        applyBoardFilters(labelFilter, deliveryFrom, value, fabricFilter);
    }

    function handleLabelFilterChange(value: string) {
        applyBoardFilters(value as LabelFilter, deliveryFrom, deliveryTo, fabricFilter);
    }

    function handleFabricFilterChange(value: string) {
        applyBoardFilters(labelFilter, deliveryFrom, deliveryTo, value);
    }

    const reportLocalRejection = useCallback((order: BoardOrder, message: string, method: MovementMethod) => {
        setErrorMessage(message);
        setMutationState({ message, status: 'error', toastId: crypto.randomUUID() });
        setAnnouncement(`${orderId(order.publicNumber)} no se movió. ${message}`);
        focusOrderControl(order.id, method);
    }, [focusOrderControl]);

    const openPaymentConfirmation = useCallback((order: BoardOrder, source: MoveSource, method: MovementMethod) => {
        setErrorMessage(null);
        setPaymentRequest({ order, source, method });
        setAnnouncement(`Se abrió la confirmación de cobro para ${orderId(order.publicNumber)}.`);
    }, []);

    function closePaymentConfirmation(announce = true) {
        if (!paymentRequest) return;
        const request = paymentRequest;
        setPaymentRequest(null);
        if (announce) {
            setAnnouncement(`Cancelaste la confirmación de cobro de ${orderId(request.order.publicNumber)}. El pedido permanece en ${stageName(request.source.currentStageId)}.`);
        }
        focusOrderControl(request.order.id, request.method);
    }

    function requestLabelChange(order: BoardOrder, label: OrderLabel | null) {
        if (order.label === label) return;
        if (pendingOrderIds.has(order.id)) {
            setAnnouncement(`${orderId(order.publicNumber)} ya tiene un cambio en curso.`);
            return;
        }

        const formData = new FormData();
        formData.set('orderId', order.id);
        formData.set('label', label ?? '');
        formData.set('expectedUpdatedAt', order.updatedAt);

        setErrorMessage(null);
        setMutationState({});
        setPendingOrderIds((current) => new Set(current).add(order.id));
        setColumns((current) => replaceBoardOrder(current, { ...order, label }));
        setQuickView((current) => current?.id === order.id ? { ...current, label } : current);
        setAnnouncement(`Actualizando la etiqueta de ${orderId(order.publicNumber)}.`);

        startTransition(async () => {
            try {
                const result = await setOrderLabelAction({}, formData);
                if (result.status === 'success') {
                    const updatedOrder = result.reconciledOrder ?? {
                        ...order,
                        label: result.updatedOrder?.label ?? label,
                        updatedAt: result.updatedOrder?.updatedAt ?? order.updatedAt,
                    };
                    setColumns((current) => replaceBoardOrder(current, updatedOrder));
                    setQuickView((current) => current?.id === order.id ? { ...current, label: updatedOrder.label, expectedUpdatedAt: updatedOrder.updatedAt } : current);
                    setAnnouncement(`${orderId(order.publicNumber)} ahora tiene la etiqueta ${label ? orderLabelName(label) : 'Sin etiqueta'}.`);
                } else {
                    const canonicalOrder = result.reconciledOrder ?? order;
                    setColumns((current) => replaceBoardOrder(current, canonicalOrder));
                    setQuickView((current) => current?.id === order.id ? { ...current, label: canonicalOrder.label, expectedUpdatedAt: canonicalOrder.updatedAt } : current);
                    setErrorMessage(result.message ?? 'No se pudo actualizar la etiqueta. Intentá nuevamente.');
                    setMutationState(result);
                    setAnnouncement(`${orderId(order.publicNumber)} conservó su etiqueta anterior. ${result.message ?? 'Intentá nuevamente.'}`);
                }
            } catch {
                try {
                    const canonicalOrder = await reconcileOrderLabelAction(order.id);
                    setColumns((current) => replaceBoardOrder(current, canonicalOrder ?? order));
                    setQuickView((current) => current?.id === order.id ? { ...current, label: canonicalOrder?.label ?? order.label, expectedUpdatedAt: canonicalOrder?.updatedAt ?? order.updatedAt } : current);
                    const message = canonicalOrder
                        ? `${orderId(order.publicNumber)} quedó con la etiqueta ${canonicalOrder.label ? orderLabelName(canonicalOrder.label) : 'Sin etiqueta'}.`
                        : 'Estado no confirmado. Recargá el tablero para verificar la etiqueta.';
                    setErrorMessage(canonicalOrder ? null : message);
                    setMutationState(canonicalOrder ? {} : { message, status: 'error', toastId: crypto.randomUUID() });
                    setAnnouncement(message);
                } catch {
                    const message = 'Estado no confirmado. Recargá el tablero para verificar la etiqueta.';
                    setColumns((current) => replaceBoardOrder(current, order));
                    setQuickView((current) => current?.id === order.id ? { ...current, label: order.label, expectedUpdatedAt: order.updatedAt } : current);
                    setErrorMessage(message);
                    setMutationState({ message, status: 'error', toastId: crypto.randomUUID() });
                    setAnnouncement(message);
                }
            } finally {
                clearPending(order.id);
            }
        });
    }

    function confirmPayment() {
        if (!paymentRequest || pendingOrderIds.has(paymentRequest.order.id)) return;
        const { order, source, method } = paymentRequest;
        const formData = new FormData();
        formData.set('orderId', order.id);
        formData.set('expectedUpdatedAt', source.updatedAt);
        formData.set('idempotencyKey', crypto.randomUUID());

        setErrorMessage(null);
        setPendingOrderIds((current) => new Set(current).add(order.id));
        setAnnouncement(`Confirmando el cobro de ${orderId(order.publicNumber)}.`);
        startTransition(async () => {
            try {
                const result = await confirmOrderPaymentAction({}, formData);
                if (result.status === 'success') {
                    setMobileStageId(result.reconciledOrder?.currentStageId ?? paidStageId ?? source.currentStageId);
                    setColumns((current) =>
                        result.reconciledOrder
                            ? replaceBoardOrder(current, result.reconciledOrder)
                            : moveBoardOrder(current, order.id, paidStageId ?? source.currentStageId, result.confirmedAt),
                    );
                    setMutationState(result);
                    setPaymentRequest(null);
                    setAnnouncement(result.message ?? `${orderId(order.publicNumber)} quedó confirmado como Pagado.`);
                } else {
                    if (result.reconciledOrder) {
                        setMobileStageId(result.reconciledOrder.currentStageId);
                        setColumns((current) => replaceBoardOrder(current, result.reconciledOrder!));
                    }
                    setErrorMessage(result.message ?? 'No se pudo confirmar el cobro. Intentá nuevamente.');
                    setMutationState(result);
                    setPaymentRequest(null);
                    setAnnouncement(`${orderId(order.publicNumber)} no se confirmó. ${result.message ?? 'Intentá nuevamente.'}`);
                }
            } catch {
                const canonicalOrder = await reconcileOrderAction(order.id);
                if (canonicalOrder) {
                    setMobileStageId(canonicalOrder.currentStageId);
                    setColumns((current) => moveBoardOrder(current, order.id, canonicalOrder.currentStageId, canonicalOrder.updatedAt));
                    const message = `Estado actualizado: ${orderId(order.publicNumber)} permanece en ${stageName(canonicalOrder.currentStageId)}.`;
                    setErrorMessage(message);
                    setMutationState({ message, status: 'error', toastId: crypto.randomUUID() });
                    setPaymentRequest(null);
                    setAnnouncement(message);
                } else {
                    const message = 'Estado no confirmado. Recargá el tablero para verificar el cobro.';
                    setErrorMessage(message);
                    setMutationState({ message, status: 'error', toastId: crypto.randomUUID() });
                    setPaymentRequest(null);
                    setAnnouncement(message);
                }
            } finally {
                clearPending(order.id);
                focusOrderControl(order.id, method);
            }
        });
    }

    const requestMove = useCallback((source: MoveSource, targetStageId: string, method: MovementMethod) => {
        const order = ordersById.get(source.id);
        if (!order) return;
        if (pendingOrderIds.has(source.id)) {
            setAnnouncement(`${orderId(order.publicNumber)} ya tiene un movimiento en curso.`);
            return;
        }
        if (source.currentStageId === targetStageId) {
            setAnnouncement(`${orderId(order.publicNumber)} permanece en ${stageName(source.currentStageId)}.`);
            focusOrderControl(source.id, method);
            return;
        }
        if (source.currentStageId === paidStageId && (!canDeliverPaidOrders || stagesById.get(targetStageId)?.code !== 'delivered')) {
            reportLocalRejection(order, 'Solo se permite entregar un pedido pagado.', method);
            return;
        }
        if (targetStageId === paidStageId) {
            if (!canConfirmPayment) {
                reportLocalRejection(order, 'No tenés permiso para confirmar pagos.', method);
                return;
            }
            openPaymentConfirmation(order, source, method);
            return;
        }

        const targetName = stageName(targetStageId);
        const sourceName = stageName(source.currentStageId);
        const formData = new FormData();
        formData.set('orderId', source.id);
        formData.set('fromStageId', source.currentStageId);
        formData.set('toStageId', targetStageId);
        formData.set('expectedUpdatedAt', source.updatedAt);
        formData.set('idempotencyKey', crypto.randomUUID());

        setErrorMessage(null);
        setPendingOrderIds((current) => new Set(current).add(source.id));
        setMobileStageId(targetStageId);
        setColumns((current) => moveBoardOrder(current, source.id, targetStageId));
        setAnnouncement(`Moviendo ${orderId(order.publicNumber)} de ${sourceName} a ${targetName}.`);

        startTransition(async () => {
            try {
                const result = await moveOrderAction({}, formData);
                if (result.status === 'success' && result.movedOrder) {
                    setMobileStageId(result.movedOrder.toStageId);
                    const message = `${orderId(order.publicNumber)} se movió de ${sourceName} a ${targetName}.`;
                    setColumns((current) => moveBoardOrder(current, source.id, result.movedOrder!.toStageId, result.movedOrder!.updatedAt));
                    setMutationState({ ...result, message });
                    setAnnouncement(message);
                } else {
                    if (result.reconciledOrder || !result.outcomeUnknown) {
                        const canonicalStageId = result.reconciledOrder?.currentStageId ?? source.currentStageId;
                        const canonicalUpdatedAt = result.reconciledOrder?.updatedAt ?? source.updatedAt;
                        setMobileStageId(canonicalStageId);
                        setColumns((current) => moveBoardOrder(current, source.id, canonicalStageId, canonicalUpdatedAt));
                    }
                    setErrorMessage(result.message ?? 'No se pudo mover el pedido. Intentá nuevamente.');
                    setMutationState(result);
                    setAnnouncement(result.outcomeUnknown ? result.message ?? 'Estado no confirmado.' : `${orderId(order.publicNumber)} no se movió. ${result.message ?? 'Intentá nuevamente.'}`);
                }
            } catch {
                try {
                    const canonicalOrder = await reconcileOrderAction(source.id);
                    if (canonicalOrder) {
                        setMobileStageId(canonicalOrder.currentStageId);
                        const canonicalStageName = stageName(canonicalOrder.currentStageId);
                        const confirmed = canonicalOrder.currentStageId === targetStageId;
                        const message = confirmed
                            ? `${orderId(order.publicNumber)} se confirmó en ${canonicalStageName}.`
                            : `${orderId(order.publicNumber)} quedó en ${canonicalStageName}. Actualizá el tablero antes de continuar.`;
                        setColumns((current) => moveBoardOrder(current, source.id, canonicalOrder.currentStageId, canonicalOrder.updatedAt));
                        setErrorMessage(confirmed ? null : message);
                        setMutationState({ message, status: confirmed ? 'success' : 'error', toastId: crypto.randomUUID() });
                        setAnnouncement(message);
                    } else {
                        const message = 'Estado no confirmado. Recargá el tablero para verificar el movimiento.';
                        setErrorMessage(message);
                        setMutationState({ message, status: 'error', toastId: crypto.randomUUID() });
                        setAnnouncement(`${orderId(order.publicNumber)} tiene estado no confirmado. Recargá el tablero.`);
                    }
                } catch {
                    const message = 'Estado no confirmado. Recargá el tablero para verificar el movimiento.';
                    setErrorMessage(message);
                    setMutationState({ message, status: 'error', toastId: crypto.randomUUID() });
                    setAnnouncement(`${orderId(order.publicNumber)} tiene estado no confirmado. Recargá el tablero.`);
                }
            } finally {
                clearPending(source.id);
                focusOrderControl(source.id, method);
            }
        });
    }, [canConfirmPayment, canDeliverPaidOrders, clearPending, focusOrderControl, openPaymentConfirmation, ordersById, paidStageId, pendingOrderIds, reportLocalRejection, stageName, stagesById]);

    function handleDragStart(event: DragStartEvent) {
        const order = findOrder(String(event.active.id));
        if (!order) return;
        const initialRect = event.active.rect.current.initial;
        const activeNode = initialRect ? null : document.querySelector<HTMLElement>(`[data-order-id="${String(event.active.id)}"]`);
        const resolvedRect = initialRect ?? activeNode?.getBoundingClientRect() ?? null;
        const clientX = 'clientX' in event.activatorEvent ? event.activatorEvent.clientX : null;
        const clientY = 'clientY' in event.activatorEvent ? event.activatorEvent.clientY : null;
        setDragPreviewAnchor(resolvedRect && typeof clientX === 'number' && typeof clientY === 'number' ? { x: clientX - resolvedRect.left, y: clientY - resolvedRect.top } : null);
        setActiveDragId(order.id);
        setAnnouncement(`Tomaste ${orderId(order.publicNumber)} desde ${stageName(order.currentStageId)}. Elegí una etapa y soltá para moverlo, o presioná Escape para cancelar.`);
    }

    function handleDragOver(event: DragOverEvent) {
        const order = findOrder(String(event.active.id));
        if (!order) return;
        if (!event.over) {
            setAnnouncement(`${orderId(order.publicNumber)} está fuera de una etapa.`);
            return;
        }

        const targetStageId = String(event.over.id);
        if (targetStageId === order.currentStageId) {
            setAnnouncement(`${orderId(order.publicNumber)} está sobre su etapa actual. Soltar no realizará cambios.`);
        } else if (order.currentStageId === paidStageId && columns.find((column) => column.id === targetStageId)?.code === 'delivered' && canDeliverPaidOrders) {
            setAnnouncement(`${orderId(order.publicNumber)} está sobre Entregado. Soltá para entregar el pedido.`);
        } else if (targetStageId === paidStageId && order.currentStageId !== paidStageId) {
            setAnnouncement(
                canConfirmPayment
                    ? `${orderId(order.publicNumber)} está sobre Pagado. Soltá para confirmar el cobro.`
                    : `Pagado no está disponible como destino para ${orderId(order.publicNumber)}.`,
            );
        } else if (order.currentStageId === paidStageId) {
            setAnnouncement(`Pagado no está disponible como origen para ${orderId(order.publicNumber)}.`);
        } else {
            setAnnouncement(`${orderId(order.publicNumber)} está sobre ${stageName(targetStageId)}. Soltá para moverlo.`);
        }
    }

    function handleDragCancel(event: DragCancelEvent) {
        const order = findOrder(String(event.active.id));
        setActiveDragId(null);
        setDragPreviewAnchor(null);
        if (!order) return;
        setAnnouncement(`Cancelaste el movimiento de ${orderId(order.publicNumber)}. Permanece en ${stageName(order.currentStageId)}.`);
        focusOrderControl(order.id, 'dnd');
    }

    function handleDragEnd(event: DragEndEvent) {
        const order = findOrder(String(event.active.id));
        setActiveDragId(null);
        setDragPreviewAnchor(null);
        if (!order) return;
        if (!event.over) {
            setAnnouncement(`Cancelaste el movimiento de ${orderId(order.publicNumber)}. No se seleccionó una etapa.`);
            focusOrderControl(order.id, 'dnd');
            return;
        }

        requestMove({ id: order.id, currentStageId: order.currentStageId, updatedAt: order.updatedAt }, String(event.over.id), 'dnd');
    }

    const dndAnnouncements: Announcements = {
        onDragStart({ active }) {
            const order = findOrder(String(active.id));
            return order ? `Tomaste ${orderId(order.publicNumber)}.` : 'Tomaste un pedido.';
        },
        onDragOver({ active, over }) {
            const order = findOrder(String(active.id));
            if (!order || !over) return 'El pedido está fuera de una etapa.';
            return `${orderId(order.publicNumber)} está sobre ${stageName(String(over.id))}.`;
        },
        onDragEnd({ active, over }) {
            const order = findOrder(String(active.id));
            if (!order || !over) return 'Movimiento cancelado.';
            return `${orderId(order.publicNumber)} se soltó sobre ${stageName(String(over.id))}.`;
        },
        onDragCancel({ active }) {
            const order = findOrder(String(active.id));
            return order ? `Cancelaste el movimiento de ${orderId(order.publicNumber)}.` : 'Movimiento cancelado.';
        },
    };

    const hasInvalidDeliveryRange = Boolean(deliveryFrom && deliveryTo && deliveryFrom > deliveryTo);
    const hasLocalFilters = Boolean(deliveryFrom || deliveryTo || labelFilter !== 'all' || fabricFilter !== ALL_FABRICS);
    const visibleColumns = useMemo(() => hasLocalFilters ? columns.map((column) => ({
        ...column,
        orders: column.orders.filter((order) => matchesBoardFilters(order, labelFilter, deliveryFrom, deliveryTo, fabricFilter)),
    })) : columns, [columns, deliveryFrom, deliveryTo, fabricFilter, labelFilter, hasLocalFilters]);
    const selectedOrders = useMemo(() => visibleColumns.flatMap((column) => column.orders.filter((order) => selectedOrderIds.has(order.id))), [selectedOrderIds, visibleColumns]);
    const archivableOrderCount = useMemo(() => selectedOrders.filter((order) => stagesById.get(order.currentStageId)?.code === 'delivered').length, [selectedOrders, stagesById]);
    const cancellationBlockedReason = selectedOrders.some((order) => {
        const stageCode = stagesById.get(order.currentStageId)?.code;
        return Boolean(order.paymentConfirmedAt) || stageCode === 'paid' || stageCode === 'delivered';
    })
        ? 'No se pueden anular pedidos pagados o entregados. Revertí los pagos activos y mové los entregados a una etapa operativa.'
        : null;
    const hasSelectedPendingOrder = selectedOrders.some((order) => pendingOrderIds.has(order.id));
    const totalOrderCount = useMemo(() => columns.reduce((count, column) => count + column.orders.length, 0), [columns]);
    const orderCount = useMemo(() => visibleColumns.reduce((count, column) => count + column.orders.length, 0), [visibleColumns]);
    const paymentAmount = canConfirmPayment ? (paymentRequest?.order.totalAmount ?? null) : null;
    const allFabrics = useMemo(() => {
        const fabrics = new Map<string, string>();
        for (const column of columns) {
            for (const order of column.orders) {
                for (const fabric of order.fabrics ?? []) fabrics.set(fabric.id, fabric.name);
            }
        }
        return fabrics;
    }, [columns]);
    const fabricOptions = useMemo(() => {
        const fabrics = new Map<string, string>();
        for (const column of columns) {
            for (const order of column.orders) {
                if (!matchesBoardFilters(order, labelFilter, deliveryFrom, deliveryTo, ALL_FABRICS)) continue;
                for (const fabric of order.fabrics ?? []) fabrics.set(fabric.id, fabric.name);
            }
        }
        const selectedFabric = fabricFilter === ALL_FABRICS ? undefined : allFabrics.get(fabricFilter);
        if (selectedFabric) fabrics.set(fabricFilter, selectedFabric);
        return [...fabrics.entries()].map(([value, name]) => ({ value, name })).sort((left, right) => left.name.localeCompare(right.name, 'es'));
    }, [allFabrics, columns, deliveryFrom, deliveryTo, fabricFilter, labelFilter]);
    const activeFilterCount = [initialSearch.trim(), deliveryFrom || deliveryTo, labelFilter !== 'all', fabricFilter !== ALL_FABRICS].filter(Boolean).length;
    const hasActiveFilters = activeFilterCount > 0;
    const dragOverlay = (
        <DragOverlay dropAnimation={null}>
            {activeOrder ? (
                <div
                    className={`absolute w-72 max-w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 rounded-lg border border-primary p-4 shadow-lg forced-colors:outline forced-colors:outline-2 forced-colors:outline-[Highlight] ${orderLabelCardClassName(activeOrder.label)}`}
                    data-testid="drag-overlay"
                    style={{ left: dragPreviewAnchor?.x ?? '50%', top: dragPreviewAnchor?.y ?? '50%' }}>
                    <OrderSummary order={activeOrder} />
                </div>
            ) : null}
        </DragOverlay>
    );

    function changeOrderSelection(orderIdValue: string, selected: boolean) {
        setSelectedOrderIds((current) => {
            const next = new Set(current);
            if (selected) next.add(orderIdValue);
            else next.delete(orderIdValue);
            return next;
        });
    }

    async function runBulkLifecycleAction(action: BoardBulkLifecycleAction, reason: string) {
        if (isBulkActionPending || hasSelectedPendingOrder || selectedOrders.length === 0 || (action === 'cancel' && cancellationBlockedReason)) return;
        const ordersToProcess = selectedOrders;
        const orderIds = ordersToProcess.map((order) => order.id);
        setIsBulkActionPending(true);
        setBulkActionResults([]);
        setErrorMessage(null);
        setMutationState({});
        setPendingOrderIds((current) => new Set([...current, ...orderIds]));
        setAnnouncement(`${ordersToProcess.length} pedidos seleccionados en proceso.`);

        try {
            const results = await Promise.all(ordersToProcess.map(async (order): Promise<BoardBulkActionResult> => {
                if (action === 'archive' && stagesById.get(order.currentStageId)?.code !== 'delivered') {
                    return { message: 'Solo se pueden archivar pedidos de la etapa Entregado.', orderId: order.id, publicNumber: order.publicNumber, status: 'error' };
                }

                const formData = new FormData();
                formData.set('orderId', order.id);
                formData.set('expectedUpdatedAt', order.updatedAt);
                formData.set('idempotencyKey', crypto.randomUUID());
                if (action === 'cancel') formData.set('reason', reason);

                try {
                    const result = action === 'archive'
                        ? await archiveDeliveredOrderAction({}, formData)
                        : await cancelOrderAction({}, formData);
                    return {
                        message: result.message ?? (action === 'archive' ? 'No se pudo archivar el pedido entregado. Intentá nuevamente.' : 'No se pudo anular el pedido. Intentá nuevamente.'),
                        orderId: order.id,
                        publicNumber: order.publicNumber,
                        status: result.status === 'success' ? 'success' : 'error',
                    };
                } catch {
                    return {
                        message: action === 'archive' ? 'No se pudo archivar el pedido entregado. Intentá nuevamente.' : 'No se pudo anular el pedido. Intentá nuevamente.',
                        orderId: order.id,
                        publicNumber: order.publicNumber,
                        status: 'error',
                    };
                }
            }));

            const failedOrderIds = new Set(results.filter((result) => result.status === 'error').map((result) => result.orderId));
            const successfulOrderIds = new Set(results.filter((result) => result.status === 'success').map((result) => result.orderId));
            const succeededCount = successfulOrderIds.size;
            const failedCount = failedOrderIds.size;
            setColumns((current) => current.map((column) => ({ ...column, orders: column.orders.filter((order) => !successfulOrderIds.has(order.id)) })));
            setSelectedOrderIds(failedOrderIds);
            setBulkActionResults(results.filter((result) => result.status === 'error'));
            const actionLabel = action === 'archive' ? 'archiv' : 'anul';
            const message = succeededCount > 0
                ? `Se ${actionLabel}${succeededCount === 1 ? 'ó' : 'aron'} ${succeededCount}${failedCount > 0 ? ` de ${results.length}` : ''} ${failedCount > 0 || succeededCount !== 1 ? 'pedidos' : 'pedido'}${failedCount > 0 ? '; revisá los pedidos con error' : ''}.`
                : `No se pudo ${action === 'archive' ? 'archivar' : 'anular'} ningún pedido. Revisá los errores indicados.`;
            setMutationState({ message, status: succeededCount > 0 ? 'success' : 'error', toastId: crypto.randomUUID() });
            setAnnouncement(message);
        } finally {
            setIsBulkActionPending(false);
            setPendingOrderIds((current) => {
                const next = new Set(current);
                for (const orderIdValue of orderIds) next.delete(orderIdValue);
                return next;
            });
        }
    }

    function clearBulkSelection() {
        setSelectedOrderIds(new Set());
        setBulkActionResults([]);
    }

    return (
        <DndContext
            accessibility={{
                announcements: dndAnnouncements,
                screenReaderInstructions: {
                    draggable:
                        'Para tomar un pedido, presioná Espacio. Usá las flechas para buscar una etapa, Espacio para soltar o Escape para cancelar. También podés usar el selector Mover pedido.',
                },
            }}
            collisionDetection={collisionDetectionStrategy}
            id="order-board-dnd"
            onDragCancel={handleDragCancel}
            onDragEnd={handleDragEnd}
            onDragOver={handleDragOver}
            onDragStart={handleDragStart}
            sensors={sensors}>
            <section aria-label="Tablero de pedidos" className="mt-5 flex min-w-0 flex-col gap-4 lg:min-h-0 lg:flex-1">
                <p aria-atomic="true" aria-live="assertive" className="sr-only" data-testid="board-announcement">
                    {announcement}
                </p>
                <div className="sticky top-[4.25rem] z-30 flex flex-col gap-2 bg-background pb-2 pt-1 lg:top-0" data-testid="board-sticky-controls">
                    {canManageOrderLifecycle ? (
                        <BoardBulkActions
                            archivableOrderCount={archivableOrderCount}
                            cancelBlockedReason={cancellationBlockedReason}
                            isPending={isBulkActionPending || hasSelectedPendingOrder}
                            onClearSelection={clearBulkSelection}
                            onConfirm={runBulkLifecycleAction}
                            results={bulkActionResults}
                            selectedOrders={selectedOrders}
                        />
                    ) : null}
                    <div className="flex flex-col" data-testid="board-filters" ref={filtersRef}>
                        <div className="flex flex-wrap items-center gap-2">
                            <button aria-controls="board-filters-panel" aria-expanded={filtersOpen} className="flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-3 text-xs font-medium text-foreground outline-none transition-colors hover:border-primary/50 hover:bg-primary/5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 lg:min-h-10" onClick={() => setFiltersOpen((current) => !current)} type="button">
                                <Filter aria-hidden="true" className="size-3.5 text-primary" />
                                Filtros
                                {activeFilterCount ? <span className="rounded-full bg-primary px-1.5 py-0.5 font-mono text-[10px] leading-none text-primary-foreground">{activeFilterCount}</span> : null}
                                <ChevronDown aria-hidden="true" className={`size-3.5 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none ${filtersOpen ? 'rotate-180' : ''}`} />
                            </button>
                            {hasActiveFilters ? <Button className="h-11 rounded-xl px-2 text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline lg:h-10" onClick={clearFilters} type="button" variant="ghost">Limpiar filtros</Button> : null}
                        </div>
                        <div aria-hidden={!filtersOpen} className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none ${filtersOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`} id="board-filters-panel" inert={!filtersOpen}>
                            <div className="min-h-0 overflow-hidden">
                                <div className="mt-3 grid gap-4 rounded-xl border border-border bg-card p-4 shadow-xs md:grid-cols-2 xl:grid-cols-6">
                                <Field className="gap-1 md:col-span-2">
                                    <FieldLabel className="text-xs" htmlFor="order-board-search">Buscar</FieldLabel>
                                    <form action="/orders" className="flex gap-2" method="get" role="search">
                                        <label className="relative min-w-0 flex-1" htmlFor="order-board-search">
                                            <span className="sr-only">Buscar por cliente, equipo, teléfono o número de pedido</span>
                                            <Input autoFocus={Boolean(initialSearch)} className="h-9 rounded-lg bg-background pr-2" defaultValue={initialSearch} id="order-board-search" name="search" placeholder="Cliente, equipo, teléfono o PED-000001" />
                                        </label>
                                        <Button className="h-9 shrink-0 rounded-lg px-3" type="submit">Buscar</Button>
                                    </form>
                                </Field>
                                <Field className="gap-1">
                                    <FieldLabel className="text-xs" htmlFor="delivery-from">Desde</FieldLabel>
                                    <DatePickerField className="h-9 rounded-lg bg-background font-mono text-xs tabular-nums" id="delivery-from" label="Desde" triggerLabel="Abrir calendario para Desde" max={deliveryTo || undefined} onChange={handleDeliveryFromChange} required={false} value={deliveryFrom} />
                                </Field>
                                <Field className="gap-1">
                                    <FieldLabel className="text-xs" htmlFor="delivery-to">Hasta</FieldLabel>
                                    <DatePickerField className="h-9 rounded-lg bg-background font-mono text-xs tabular-nums" id="delivery-to" label="Hasta" triggerLabel="Abrir calendario para Hasta" min={deliveryFrom || undefined} onChange={handleDeliveryToChange} required={false} value={deliveryTo} />
                                </Field>
                                <Field className="gap-1">
                                    <FieldLabel className="text-xs" htmlFor="board-label-filter">Etiqueta</FieldLabel>
                                    <Select onValueChange={handleLabelFilterChange} value={labelFilter}>
                                        <SelectTrigger aria-label="Filtrar pedidos por etiqueta" className="h-9 min-w-0 rounded-lg bg-background px-3 shadow-none" id="board-label-filter">
                                            <SelectValue placeholder="Todas las etiquetas" />
                                        </SelectTrigger>
                                        <SelectContent className={selectContentMotionClass}>
                                            <SelectGroup>
                                                <SelectItem value="all">Todas las etiquetas</SelectItem>
                                                <SelectItem value="none">Sin etiqueta</SelectItem>
                                                {orderLabelOptions.map((option) => (
                                                    <SelectItem key={option.value} value={option.value}>
                                                        {option.name}
                                                    </SelectItem>
                                                ))}
                                            </SelectGroup>
                                        </SelectContent>
                                    </Select>
                                </Field>
                                <Field className="gap-1">
                                    <FieldLabel className="text-xs" htmlFor="board-fabric-filter">Tela</FieldLabel>
                                    <Select onValueChange={handleFabricFilterChange} value={fabricFilter}>
                                        <SelectTrigger aria-label="Filtrar pedidos por tela" className="h-9 min-w-0 rounded-lg bg-background px-3 shadow-none" id="board-fabric-filter">
                                            <SelectValue placeholder="Todas las telas" />
                                        </SelectTrigger>
                                        <SelectContent className={selectContentMotionClass}>
                                            <SelectGroup>
                                                <SelectItem value={ALL_FABRICS}>Todas las telas</SelectItem>
                                                {fabricOptions.map((option) => (
                                                    <SelectItem key={option.value} value={option.value}>
                                                        {option.name}
                                                    </SelectItem>
                                                ))}
                                            </SelectGroup>
                                        </SelectContent>
                                    </Select>
                                </Field>
                                {hasInvalidDeliveryRange ? <p className="text-xs text-error md:col-span-2 xl:col-span-6" role="alert">La fecha Desde no puede superar Hasta.</p> : null}
                                </div>
                            </div>
                        </div>
                    </div>
                    <details className="group/label-reference relative w-fit max-w-full">
                        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl border border-border bg-card px-3 text-xs font-medium text-foreground shadow-xs outline-none transition-colors hover:border-primary/50 hover:bg-primary/5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 [&::-webkit-details-marker]:hidden lg:min-h-10">
                            <Tag aria-hidden="true" className="size-3.5 text-primary" />
                            Referencia de etiquetas
                            <ChevronDown aria-hidden="true" className="size-3.5 text-muted-foreground transition-transform duration-150 group-open/label-reference:rotate-180 motion-reduce:transition-none" />
                        </summary>
                        <div className="absolute left-0 top-full z-20 mt-2 w-[min(34rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-border bg-card shadow-lg">
                            <div className="border-b border-border bg-surface-muted px-4 py-3">
                                <p className="text-sm font-medium text-foreground">Qué significa cada color</p>
                                <p className="mt-0.5 text-xs leading-5 text-muted-foreground">Estas etiquetas señalan qué necesita el pedido antes de entregarlo.</p>
                            </div>
                            <ul className="divide-y divide-border">
                                {orderLabelReferenceOptions.map((option) => (
                                    <li className="grid min-w-0 gap-1.5 px-4 py-3 sm:grid-cols-[12rem_1fr] sm:items-center sm:gap-4" key={option.value}>
                                        <span className={`w-fit rounded-full border px-2 py-1 text-[10px] font-semibold leading-none ${orderLabelClassName(option.value)}`}>
                                            {orderLabelName(option.value)}
                                        </span>
                                        <p className="text-xs leading-5 text-muted-foreground">{option.description}</p>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </details>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                        <p className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5" data-board-count data-testid="board-count">
                            <Package aria-hidden="true" className="size-3.5 text-primary" />
                            {orderCount === 1 ? '1 pedido en seguimiento' : `${orderCount} pedidos en seguimiento`}
                        </p>
                        {hasInvalidDeliveryRange ? <p className="text-error">Corregí el rango para filtrar por entrega.</p> : null}
                    </div>
                    <div aria-label="Etapas del tablero" className="mb-1 flex min-w-0 gap-2 overflow-x-auto pb-1 lg:hidden" data-testid="mobile-stage-selector" role="tablist">
                        {visibleColumns.map((column, index) => {
                            const isSelected = column.id === selectedMobileStageId;
                            const orderLabel = column.orders.length === 1 ? 'pedido' : 'pedidos';
                            return (
                                <button
                                    aria-controls={`stage-panel-${column.id}`}
                                    aria-label={`${column.name}, ${column.orders.length} ${orderLabel}`}
                                    aria-selected={isSelected}
                                    className={`flex min-h-11 min-w-[10rem] shrink-0 items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left text-sm font-medium outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 motion-reduce:transition-none ${
                                        isSelected
                                            ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                                            : 'border-border bg-card text-foreground hover:border-primary/50 hover:bg-primary/10'
                                    }`}
                                    id={`mobile-stage-tab-${column.id}`}
                                    key={column.id}
                                    onClick={() => setMobileStageId(column.id)}
                                    onKeyDown={(event) => handleMobileStageKeyDown(event, index)}
                                    role="tab"
                                    tabIndex={isSelected ? 0 : -1}
                                    type="button">
                                    <span className="min-w-0 truncate">{column.name}</span>
                                    <span className="rounded-full border border-current px-2 py-0.5 font-mono text-[11px] tabular-nums">{column.orders.length}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>
                {totalOrderCount === 0 ? (
                    <Alert>
                        <PackageOpen aria-hidden="true" />
                        <AlertTitle>Todavía no hay pedidos en el tablero</AlertTitle>
                        <AlertDescription>
                            {canCreateOrders ? 'Creá un pedido para incorporarlo a Pedido recibido.' : 'Cuando se registren pedidos, se organizarán aquí por etapa.'}
                        </AlertDescription>
                    </Alert>
                ) : null}
                {totalOrderCount > 0 && orderCount === 0 ? (
                    <Alert>
                        <Tag aria-hidden="true" />
                        <AlertTitle>No hay pedidos con estos filtros</AlertTitle>
                        <AlertDescription>Ajustá los filtros o elegí “Limpiar filtros” para volver a mostrar pedidos.</AlertDescription>
                    </Alert>
                ) : null}
                {errorMessage ? (
                    <Alert variant="destructive">
                        <AlertCircle aria-hidden="true" />
                        <AlertTitle>No pudimos actualizar el pedido</AlertTitle>
                        <AlertDescription>{errorMessage}</AlertDescription>
                    </Alert>
                ) : null}
                {mutationState.status === 'success' ? (
                    <p className="inline-flex w-fit max-w-full items-center gap-2 rounded-xl border border-success/20 bg-success px-3 py-2 text-xs text-success-foreground" role="status">
                        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-success text-success-foreground"><CircleCheck aria-hidden="true" className="size-3.5" /></span>
                        {mutationState.message}
                    </p>
                ) : null}
                {quickViewError ? (
                    <Alert variant="destructive">
                        <AlertCircle aria-hidden="true" />
                        <AlertTitle>No pudimos abrir la vista rápida</AlertTitle>
                        <AlertDescription>{quickViewError}</AlertDescription>
                    </Alert>
                ) : null}
                {isQuickViewPending ? (
                    <p aria-live="polite" className="text-sm text-muted-foreground">
                        Cargando vista rápida...
                    </p>
                ) : null}
                {quickView ? (
                    <OrderQuickViewPanel
                        data={quickView}
                        onClose={closeQuickView}
                        isLabelPending={pendingOrderIds.has(quickView.id)}
                        onLabelChange={(label) => {
                            const order = findOrder(quickView.id);
                            if (order) requestLabelChange(order, label);
                        }}
                        onReconciled={(reconciledOrder) => {
                            if (reconciledOrder) {
                                setMobileStageId(reconciledOrder.currentStageId);
                                setColumns((current) => replaceBoardOrder(current, reconciledOrder));
                            }
                            closeQuickView();
                        }}
                        stageNames={stageNames}
                    />
                ) : null}
                <div className="w-full min-w-0 overflow-visible lg:min-h-48 lg:flex-1 lg:overflow-x-auto lg:overflow-y-auto" data-testid="board-scroll-container">
                    <div className="flex w-full min-w-0 max-w-full flex-col gap-4 lg:min-h-full lg:w-max lg:max-w-none lg:flex-row lg:overscroll-x-contain lg:pb-3">
                        {visibleColumns.map((column) => (
                            <div className={`${column.id === selectedMobileStageId ? 'block' : 'hidden'} lg:block lg:w-[18.75rem] lg:shrink-0`} data-testid={`mobile-stage-panel-${column.code}`} key={column.id}>
                                <BoardColumnView
                                    activeOrder={activeOrder}
                                    canConfirmPayment={canConfirmPayment}
                                    canDeliverPaidOrders={canDeliverPaidOrders}
                                    column={column}
                                    paidStageId={paidStageId}>
                                    {column.orders.map((order) => (
                                        <DraggableOrderCard
                                            canConfirmPayment={canConfirmPayment}
                                            canDeliverPaidOrders={canDeliverPaidOrders}
                                            canManageOrderLifecycle={canManageOrderLifecycle}
                                            disableDragOnMobile={isMobileBoard}
                                            availableDestinations={stageDestinationsByStage.get(order.currentStageId) ?? []}
                                            isPending={pendingOrderIds.has(order.id)}
                                            isSelected={selectedOrderIds.has(order.id)}
                                            key={order.id}
                                            onMove={requestMove}
                                            onQuickView={openQuickView}
                                            onSelectionChange={changeOrderSelection}
                                            order={order}
                                            paidStageId={paidStageId}
                                            selectionDisabled={isBulkActionPending || pendingOrderIds.has(order.id)}
                                        />
                                    ))}
                                </BoardColumnView>
                            </div>
                        ))}
                    </div>
                </div>
            </section>
            <AlertDialog
                open={Boolean(paymentRequest)}
                onOpenChange={(open) => {
                    if (!open && !pendingOrderIds.size) closePaymentConfirmation();
                }}>
                {paymentRequest ? (
                    <AlertDialogContent>
                        <AlertDialogHeader>
                            <AlertDialogTitle>Confirmar cobro</AlertDialogTitle>
                            <AlertDialogDescription>
                                Esta acción registrará el cobro total, un ingreso en caja cuando corresponda y moverá el pedido a Pagado. El actor y la hora del servidor quedarán en el
                                historial.
                            </AlertDialogDescription>
                        </AlertDialogHeader>
                        <dl className="flex flex-col gap-3 rounded-lg border border-border bg-muted/30 p-4 text-sm">
                            <div className="flex items-center justify-between gap-4">
                                <dt className="text-muted-foreground">Pedido</dt>
                                <dd className="font-mono font-semibold">{orderId(paymentRequest.order.publicNumber)}</dd>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                                <dt className="text-muted-foreground">Cliente</dt>
                                <dd className="text-right font-medium">{paymentRequest.order.customerName}</dd>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                                <dt className="text-muted-foreground">Importe total</dt>
                                <dd className="font-mono font-semibold tabular-nums">
                                    {paymentAmount === null ? 'El importe se mostrará solo a los roles autorizados.' : formatArs(String(paymentAmount))}
                                </dd>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                                <dt className="text-muted-foreground">Destino</dt>
                                <dd className="font-medium">Pagado</dd>
                            </div>
                        </dl>
                        <AlertDialogFooter>
                            <AlertDialogCancel disabled={pendingOrderIds.has(paymentRequest.order.id)}>Cancelar</AlertDialogCancel>
                            <AlertDialogAction asChild>
                                <Button disabled={pendingOrderIds.has(paymentRequest.order.id)} onClick={confirmPayment} type="button">
                                    {pendingOrderIds.has(paymentRequest.order.id) ? 'Confirmando...' : 'Confirmar cobro'}
                                </Button>
                            </AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                ) : null}
            </AlertDialog>
            {typeof document === 'undefined' ? dragOverlay : createPortal(dragOverlay, document.body)}
        </DndContext>
    );
}
