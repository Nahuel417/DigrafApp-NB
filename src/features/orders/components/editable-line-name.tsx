"use client";

import { Loader2, Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { updateOrderLineNameAction } from "../detail-actions";

export function EditableLineName({
  expectedUpdatedAt,
  fallback,
  lineId,
  name,
  onSaved,
  orderId,
  position,
  readOnly = false,
}: {
  expectedUpdatedAt?: string;
  fallback: string;
  lineId?: string;
  name: string | null;
  onSaved?: (name: string | null, updatedAt?: string) => void;
  orderId?: string;
  position: number;
  readOnly?: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name ?? "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancelRef = useRef(false);
  const savingRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const [lastName, setLastName] = useState(name ?? "");
  const displayName = value.trim() || fallback;

  const incomingName = name ?? "";
  if (incomingName !== lastName) {
    setLastName(incomingName);
    if (!editing) setValue(incomingName);
  }

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  useEffect(() => {
    if (!saved) return;
    const timeout = window.setTimeout(() => setSaved(false), 1600);
    return () => window.clearTimeout(timeout);
  }, [saved]);

  async function save() {
    if (savingRef.current) return;
    const nextName = value.trim();
    if (nextName === (name ?? "").trim()) {
      setEditing(false);
      return;
    }

    setEditing(false);
    if (!orderId || !lineId || !expectedUpdatedAt) {
      onSaved?.(nextName || null);
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.set("orderId", orderId);
      formData.set("lineId", lineId);
      formData.set("name", nextName);
      formData.set("expectedUpdatedAt", expectedUpdatedAt);
      formData.set("idempotencyKey", crypto.randomUUID());
      const result = await updateOrderLineNameAction({}, formData);
      if (result.status !== "success" || !result.updatedOrder) {
        setValue(name ?? "");
        setError(result.message ?? "No se pudo guardar el nombre.");
        return;
      }
      setValue(result.line?.name ?? nextName);
      onSaved?.(result.line?.name ?? (nextName || null), result.updatedOrder.updatedAt);
      setSaved(true);
      router.refresh();
    } catch {
      setValue(name ?? "");
      setError("No se pudo guardar el nombre. Intentá nuevamente.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  if (readOnly) {
    return <p className="mt-1 max-w-full overflow-x-auto whitespace-nowrap text-sm font-medium">{name?.trim() || fallback}</p>;
  }

  return (
    <div className="mt-1 min-w-0">
      {editing ? (
        <input
          aria-label={`Nombre del renglón ${position + 1}`}
          className="h-8 w-full min-w-0 rounded-lg border border-input bg-background px-2 text-sm font-medium shadow-xs outline-none transition-colors focus-visible:border-primary/60 focus-visible:ring-2 focus-visible:ring-ring/30"
          maxLength={200}
          onBlur={() => {
            if (cancelRef.current) {
              cancelRef.current = false;
              return;
            }
            void save();
          }}
          onChange={(event) => setValue(event.target.value)}
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              event.currentTarget.blur();
            }
            if (event.key === "Escape") {
              event.preventDefault();
              cancelRef.current = true;
              setValue(name ?? "");
              setError(null);
              setEditing(false);
            }
          }}
          ref={inputRef}
          value={value}
        />
      ) : (
        <button
          aria-label={`Editar nombre del renglón ${position + 1}`}
          className="group/name -mx-1 flex max-w-full items-center gap-1.5 rounded-md px-1 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setError(null);
            setEditing(true);
          }}
          title="Editar nombre"
          type="button">
          <span className="min-w-0 overflow-x-auto whitespace-nowrap text-sm font-medium">{displayName}</span>
          {saving ? (
            <Loader2 aria-hidden="true" className="size-3.5 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none" />
          ) : (
            <Pencil aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground opacity-60 transition-opacity group-hover/name:opacity-100 group-focus-visible/name:opacity-100" />
          )}
        </button>
      )}
      {saving || error || saved ? (
        <p aria-live="polite" className={`mt-0.5 text-[11px] ${error ? "text-error" : "text-muted-foreground"}`}>
          {saving ? "Guardando..." : error ?? "Guardado"}
        </p>
      ) : null}
    </div>
  );
}
