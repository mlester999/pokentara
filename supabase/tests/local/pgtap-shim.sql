-- =========================================================================
-- Minimal pgTAP shim so the hosted pgTAP suite EXECUTES locally against the
-- throwaway cluster (the real pgtap extension exists only on hosted
-- Supabase). Assertions raise on failure instead of emitting TAP output —
-- a passing local run proves the suite's SQL and expectations are sound.
-- =========================================================================

create schema if not exists extensions;

create or replace function public.plan(p integer) returns text
language sql as $$ select 'plan ' || p $$;

create or replace function public.ok(p boolean, p_desc text) returns text
language plpgsql as $$
begin
  if p is not true then raise exception 'ok failed: %', p_desc; end if;
  return 'ok - ' || p_desc;
end $$;

create or replace function public.is(p_have anyelement, p_want anyelement, p_desc text)
returns text language plpgsql as $$
begin
  if p_have is distinct from p_want then
    raise exception 'is failed: % (have %, want %)', p_desc, p_have, p_want;
  end if;
  return 'ok - ' || p_desc;
end $$;

create or replace function public.matches(p_have text, p_regex text, p_desc text)
returns text language plpgsql as $$
begin
  if p_have !~ p_regex then
    raise exception 'matches failed: % (have %)', p_desc, p_have;
  end if;
  return 'ok - ' || p_desc;
end $$;

create or replace function public.has_table(p_schema text, p_table text, p_desc text)
returns text language plpgsql as $$
begin
  if not exists (
    select 1 from information_schema.tables
    where table_schema = p_schema and table_name = p_table
  ) then
    raise exception 'has_table failed: %', p_desc;
  end if;
  return 'ok - ' || p_desc;
end $$;

create or replace function public.has_column(
  p_schema text, p_table text, p_column text, p_desc text
) returns text language plpgsql as $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = p_schema and table_name = p_table and column_name = p_column
  ) then
    raise exception 'has_column failed: %', p_desc;
  end if;
  return 'ok - ' || p_desc;
end $$;

create or replace function public.lives_ok(p_sql text, p_desc text)
returns text language plpgsql as $$
begin
  execute p_sql;
  return 'ok - ' || p_desc;
exception when others then
  raise exception 'lives_ok failed: % (%)', p_desc, sqlerrm;
end $$;

create or replace function public.throws_ok(
  p_sql text, p_errcode text, p_errmsg text, p_desc text
) returns text language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if p_errcode is not null and sqlstate <> p_errcode then
      raise exception 'throws_ok failed: % (SQLSTATE % <> expected %)',
        p_desc, sqlstate, p_errcode;
    end if;
    if p_errmsg is not null and sqlerrm <> p_errmsg then
      raise exception 'throws_ok failed: % (message % <> expected %)',
        p_desc, sqlerrm, p_errmsg;
    end if;
    return 'ok - ' || p_desc;
  end;
  raise exception 'throws_ok failed: % (no error was raised)', p_desc;
end $$;

create or replace function public.finish() returns setof text
language sql as $$ select 'done'::text $$;

grant execute on function
  public.plan(integer), public.finish(),
  public.matches(text, text, text),
  public.has_table(text, text, text),
  public.throws_ok(text, text, text, text)
  to anon, authenticated;
-- ok/is are polymorphic; grant execute broadly for the test session roles.
grant execute on function public.ok(boolean, text) to anon, authenticated;
grant execute on function public.is(anyelement, anyelement, text) to anon, authenticated;
