begin;
set local search_path = '';

create or replace function public.update_order_line_name(
  p_order_id uuid,
  p_line_id uuid,
  p_name text,
  p_expected_updated_at timestamptz,
  p_idempotency_key text
)
returns table (line_id uuid, name text, order_updated_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor public.profiles%rowtype;
  target public.orders%rowtype;
  target_line public.order_lines%rowtype;
  normalized_name text;
  previous_name text;
  existing_event public.order_change_events%rowtype;
  request_fingerprint text;
begin
  actor := public.pr1a_assert_actor(array['super_admin', 'admin', 'attention']::public.app_role[]);

  if p_order_id is null or p_line_id is null or p_expected_updated_at is null
    or char_length(btrim(coalesce(p_idempotency_key, ''))) not between 1 and 200 then
    raise exception 'La solicitud de edición no es válida.';
  end if;

  normalized_name := nullif(btrim(coalesce(p_name, '')), '');
  if normalized_name is not null and char_length(normalized_name) > 200 then
    raise exception 'El nombre del renglón no puede superar los 200 caracteres.';
  end if;

  request_fingerprint := md5(concat_ws('|', p_order_id::text, p_line_id::text, coalesce(normalized_name, ''), p_expected_updated_at::text));
  select * into existing_event from public.order_change_events
  where actor_id = actor.id and idempotency_key = p_idempotency_key;
  if found then
    if existing_event.idempotency_fingerprint <> request_fingerprint then
      raise exception 'La clave de idempotencia ya fue utilizada para otra edición.';
    end if;
    select * into target_line from public.order_lines where id = p_line_id and order_id = p_order_id;
    if not found then raise exception 'El renglón seleccionado no existe.'; end if;
    return query select target_line.id, target_line.name, (select updated_at from public.orders where id = p_order_id);
    return;
  end if;

  select * into target from public.orders where id = p_order_id for update;
  if not found then raise exception 'El pedido seleccionado no existe.'; end if;
  if target.lifecycle_state <> 'active' then raise exception 'El pedido está archivado o anulado y no se puede editar.'; end if;
  if target.updated_at <> p_expected_updated_at then
    raise exception 'El pedido cambió en otra sesión. Actualizalo e intentá nuevamente.';
  end if;

  select * into target_line from public.order_lines where id = p_line_id and order_id = target.id for update;
  if not found then raise exception 'El renglón seleccionado no existe.'; end if;
  previous_name := target_line.name;
  if previous_name is not distinct from normalized_name then
    return query select target_line.id, target_line.name, target.updated_at;
    return;
  end if;

  update public.order_lines set name = normalized_name, updated_at = now()
  where id = target_line.id returning * into target_line;

  -- Name-only edits keep orders.updated_at unchanged so a pending full edit stays valid.
  insert into public.order_change_events (order_id, actor_id, action, details, change_note, order_updated_at, idempotency_key, idempotency_fingerprint)
  values (
    target.id,
    actor.id,
    'order_updated',
    jsonb_build_object('version', 1, 'changes', jsonb_build_array(jsonb_build_object('field', 'line_name', 'line_id', target_line.id, 'previous', previous_name, 'next', normalized_name))),
    null,
    target.updated_at,
    p_idempotency_key,
    request_fingerprint
  );

  return query select target_line.id, target_line.name, target.updated_at;
end;
$$;

revoke all on function public.update_order_line_name(uuid, uuid, text, timestamptz, text) from public;
grant execute on function public.update_order_line_name(uuid, uuid, text, timestamptz, text) to authenticated;

commit;
