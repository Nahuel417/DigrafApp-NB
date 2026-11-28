begin;
set local search_path = '';

alter table public.order_lines
  add column if not exists name text constraint order_lines_name_check check (name is null or char_length(btrim(name)) between 1 and 200);

create or replace function public.pr1a_insert_lines(target_order_id uuid, lines jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare line jsonb; line_row public.order_lines%rowtype; product public.catalog_products%rowtype; upper_product public.catalog_products%rowtype; lower_product public.catalog_products%rowtype; shield_id uuid; shield public.catalog_products%rowtype; legacy_snapshot jsonb;
begin
  for line in select value from jsonb_array_elements(lines) loop
    legacy_snapshot := public.pr1_snapshot_legacy_options(line->'configuration'->'legacy_options');
    if (line->>'line_type')::public.order_line_type in ('set','premium_set') then
      select * into upper_product from public.catalog_products where id = nullif(line->'configuration'->'upper'->>'product_id','')::uuid;
      select * into lower_product from public.catalog_products where id = nullif(line->'configuration'->'lower'->>'product_id','')::uuid;
      insert into public.order_lines(order_id, position, line_type, name, product_name_snapshot, quantity, color, configuration)
      values(target_order_id, (line->>'position')::integer, (line->>'line_type')::public.order_line_type, nullif(btrim(line->>'name'),''), case when (line->>'line_type') = 'premium_set' then 'Conjunto premium' else 'Conjunto' end, (line->>'quantity')::integer, nullif(btrim(line->>'color'),''), jsonb_build_object(
        'upper', line->'configuration'->'upper' || jsonb_build_object('product_name', upper_product.name, 'options', public.pr1a_snapshot_options(upper_product.id, line->'configuration'->'upper'->'options')),
        'lower', line->'configuration'->'lower' || jsonb_build_object('product_name', lower_product.name, 'options', public.pr1a_snapshot_options(lower_product.id, line->'configuration'->'lower'->'options')),
        'legacy_options', legacy_snapshot
      )) returning * into line_row;
    else
      select * into product from public.catalog_products where id = nullif(line->>'product_id','')::uuid;
      insert into public.order_lines(order_id, position, line_type, name, product_id, product_name_snapshot, quantity, color, configuration)
      values(target_order_id, (line->>'position')::integer, (line->>'line_type')::public.order_line_type, nullif(btrim(line->>'name'),''), product.id, product.name, (line->>'quantity')::integer, nullif(btrim(line->>'color'),''), jsonb_build_object(
        'product_name', product.name,
        'options', public.pr1a_snapshot_options(product.id, line->'options'),
        'legacy_options', legacy_snapshot,
        'configuration', coalesce(line->'configuration','{}'::jsonb)
      )) returning * into line_row;
    end if;
    for shield_id in select value::uuid from jsonb_array_elements_text(coalesce(line->'shield_product_ids','[]'::jsonb)) loop
      select * into shield from public.catalog_products where id = shield_id and is_active and kind = 'shield';
      if not found then raise exception 'Uno de los escudos seleccionados no está activo.'; end if;
      insert into public.order_line_shields(order_line_id, shield_product_id, shield_name_snapshot, position)
      values(line_row.id, shield.id, shield.name, (select count(*) from public.order_line_shields where order_line_id = line_row.id));
    end loop;
  end loop;
end;
$$;

commit;
