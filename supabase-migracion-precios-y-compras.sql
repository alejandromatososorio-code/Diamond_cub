-- Diamond CUB · Funciones públicas para (1) precio del crédito y (2) compras recientes.
-- Solo LEEN datos y devuelven lo mínimo. No cambian tablas ni datos existentes.
-- 1 crédito = 1100 unidades internas (igual que CREDITO en js/main.js).

-- 1) Precio de 1 crédito por método de pago (sale de payment_methods, sin mostrar cuentas ni teléfonos)
create or replace function public.precios_credito()
returns table(code text, name text, currency text, price numeric)
language sql stable security definer set search_path = public
as $$
  select m.code, m.name, m.currency, round(1100 / m.rate_to_cup, 2)
  from public.payment_methods m
  where m.enabled and m.rate_to_cup > 0
  order by m.sort_order;
$$;

-- 2) Últimas 10 compras ENTREGADAS, con el PRIMER nombre del cliente (nunca apellido), sin ID de jugador ni correo
create or replace function public.compras_recientes()
returns jsonb
language sql stable security definer set search_path = public
as $$
  with ult as (
    select o.completed_at, o.product_name, o.price_cup, o.user_id, o.product_id
    from public.orders o
    where o.status = 'completado' and o.completed_at is not null
    order by o.completed_at desc
    limit 10
  )
  select jsonb_build_object(
    'hoy', (select count(*) from public.orders o
            where o.status = 'completado'
              and o.completed_at >= (date_trunc('day', now() at time zone 'America/Havana') at time zone 'America/Havana')),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        't', u.completed_at,
        'nombre', case when coalesce(btrim(p.display_name), '') = '' then 'Cliente'
                       else left(split_part(btrim(p.display_name), ' ', 1), 16) end,
        'juego', g.name,
        'paquete', u.product_name,
        'creditos', round(u.price_cup / 1100, 2)
      ) order by u.completed_at desc)
      from ult u
      left join public.profiles p on p.id = u.user_id
      left join public.products pr on pr.id = u.product_id
      left join public.games g on g.id = pr.game_id
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.precios_credito() from public;
revoke all on function public.compras_recientes() from public;
grant execute on function public.precios_credito() to anon, authenticated;
grant execute on function public.compras_recientes() to anon, authenticated;
