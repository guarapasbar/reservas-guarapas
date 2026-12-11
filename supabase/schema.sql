-- ============================================================
-- Guarapas Bar e Espetaria — schema do Supabase
-- Rode este arquivo no SQL Editor do Supabase (uma vez só).
-- ============================================================

-- ---------- Tabela de reservas ----------
create table if not exists public.reservas (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  data date not null,
  horario time not null,
  nome text not null,
  cpf text not null,
  telefone text not null,
  area text not null check (area in ('perto', 'longe')),
  pessoas int not null check (pessoas >= 1 and pessoas <= 40),
  mesas int not null check (mesas in (1, 2)),
  aniversario boolean not null default false,
  status text not null default 'pendente',
  synced_to_drive boolean not null default false
);

-- ---------- Tabela de programação do dia ----------
create table if not exists public.programacao (
  data date primary key,
  titulo text not null,
  descricao text
);

-- ---------- Segurança (RLS) ----------
-- O site público usa a chave "anon": ela pode criar reservas e ler a
-- programação e a disponibilidade, mas NÃO pode ler os dados pessoais
-- (nome, CPF, telefone) de outras reservas.
alter table public.reservas enable row level security;
alter table public.programacao enable row level security;

-- Anon pode inserir uma reserva (a função `reservar` faz a checagem).
drop policy if exists "anon pode criar reserva" on public.reservas;
create policy "anon pode criar reserva"
  on public.reservas for insert
  to anon
  with check (true);

-- Anon NÃO tem policy de select em `reservas`: nenhum dado pessoal
-- de clientes é exposto pelo site público.

-- Anon pode ler a programação do dia.
drop policy if exists "anon pode ler programacao" on public.programacao;
create policy "anon pode ler programacao"
  on public.programacao for select
  to anon
  using (true);

-- ---------- Visão de disponibilidade (só contagens) ----------
-- O site consulta esta visão para montar o calendário: ela devolve
-- apenas a quantidade de mesas já ocupadas por dia e área, sem
-- nenhum dado pessoal.
create or replace view public.disponibilidade as
  select
    data,
    area,
    coalesce(sum(mesas), 0)::int as mesas_ocupadas,
    count(*)::int as total_reservas
  from public.reservas
  where status <> 'cancelada'
  group by data, area;

grant select on public.disponibilidade to anon;

-- ---------- Função de reserva atômica ----------
-- Insere a reserva e trava o limite de mesas do dia/área dentro da
-- mesma transação: se duas pessoas tentarem a última mesa ao mesmo
-- tempo, só uma consegue. Limites da casa: 5 mesas perto do palco e
-- 3 mesas longe do palco por dia. 1 a 25 pessoas = 1 mesa;
-- 26 a 40 pessoas = 2 mesas.
create or replace function public.reservar(
  p_data date,
  p_horario time,
  p_nome text,
  p_cpf text,
  p_telefone text,
  p_area text,
  p_pessoas int,
  p_aniversario boolean
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_mesas int;
  v_limite int;
  v_ocupadas int;
  v_id uuid;
begin
  if p_area not in ('perto', 'longe') then
    raise exception 'Área inválida. Use perto ou longe.';
  end if;

  if p_pessoas < 1 or p_pessoas > 40 then
    raise exception 'Quantidade de pessoas deve ser de 1 a 40.';
  end if;

  -- Dia de funcionamento: quarta a domingo (o site já bloqueia
  -- segunda e terça, esta é uma segunda checagem no servidor).
  if extract(dow from p_data) in (1, 2) then
    raise exception 'O bar não abre às segundas e terças-feiras.';
  end if;

  v_mesas := case when p_pessoas <= 25 then 1 else 2 end;
  v_limite := case when p_area = 'perto' then 5 else 3 end;

  -- Trava as reservas desse dia/área para ninguém furar a fila.
  select coalesce(sum(mesas), 0)
    into v_ocupadas
    from public.reservas
    where data = p_data
      and area = p_area
      and status <> 'cancelada'
    for update;

  if v_ocupadas + v_mesas > v_limite then
    raise exception 'Sem mesas disponíveis nessa área para essa data.';
  end if;

  insert into public.reservas
    (data, horario, nome, cpf, telefone, area, pessoas, mesas, aniversario)
  values
    (p_data, p_horario, p_nome, p_cpf, p_telefone, p_area, p_pessoas, v_mesas, p_aniversario)
  returning id into v_id;

  return v_id;
end;
$$;

-- A função roda com privilégio do dono do banco (security definer),
-- mas só faz o que está escrito acima: inserir uma reserva válida.
revoke all on function public.reservar(date, time, text, text, text, text, int, boolean) from public;
grant execute on function public.reservar(date, time, text, text, text, text, int, boolean) to anon, authenticated;
