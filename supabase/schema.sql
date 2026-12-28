-- =====================================================================
-- Auto Chat - estrutura do banco de dados (Supabase)
-- Execute este arquivo inteiro no "SQL Editor" do Supabase (pode rodar mais de uma vez).
--
-- Funciona em um projeto novo do Supabase e também no projeto que o sistema da
-- Dedetizadora Berbert já usa: as tabelas e regras em comum (perfis, clientes,
-- agendamentos, config) são criadas só se ainda não existirem, com as mesmas definições.
-- Assim o robô cadastra clientes e agendamentos que aparecem nos dois sistemas.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Funcionários (perfis de acesso)
-- Áreas possíveis em "permissoes": conversas, agenda (e as demais do sistema da Berbert).
-- ---------------------------------------------------------------------
create table if not exists public.perfis (
  id uuid primary key references auth.users (id) on delete cascade,
  nome text not null default '',
  email text not null default '',
  admin boolean not null default false,
  ativo boolean not null default false,
  permissoes text[] not null default '{}',
  criado_em timestamptz not null default now()
);

create or replace function public.usuario_ativo() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select ativo from perfis where id = auth.uid()), false);
$$;

create or replace function public.eh_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select ativo and admin from perfis where id = auth.uid()), false);
$$;

create or replace function public.tem_acesso(modulo text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select ativo and (admin or modulo = any (permissoes))
                   from perfis where id = auth.uid()), false);
$$;

-- O PRIMEIRO login criado vira administrador. Os demais começam bloqueados e sem
-- permissões, até um administrador liberar na tela "Equipe".
create or replace function public.novo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  primeiro boolean;
begin
  perform pg_advisory_xact_lock(4242);
  primeiro := not exists (select 1 from perfis);
  insert into perfis (id, nome, email, admin, ativo)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'nome', ''), coalesce(new.email, ''), primeiro, primeiro);
  return new;
end;
$$;

drop trigger if exists ao_criar_usuario on auth.users;
create trigger ao_criar_usuario
  after insert on auth.users
  for each row execute function public.novo_usuario();

alter table public.perfis enable row level security;

drop policy if exists perfis_ler on public.perfis;
create policy perfis_ler on public.perfis for select
  using (id = auth.uid() or public.eh_admin());
drop policy if exists perfis_admin_alterar on public.perfis;
create policy perfis_admin_alterar on public.perfis for update
  using (public.eh_admin()) with check (public.eh_admin());
drop policy if exists perfis_admin_excluir on public.perfis;
create policy perfis_admin_excluir on public.perfis for delete
  using (public.eh_admin() and id <> auth.uid());

-- ---------------------------------------------------------------------
-- Clientes, agendamentos e configurações (cada registro guarda seus campos em "dados")
-- ---------------------------------------------------------------------
create table if not exists public.clientes (
  id text primary key, dados jsonb not null default '{}',
  criado_em timestamptz not null default now(), atualizado_em timestamptz not null default now()
);
create table if not exists public.agendamentos (like public.clientes including all);
create table if not exists public.config (
  chave text primary key, valor jsonb not null default '{}'
);
alter table public.clientes enable row level security;
alter table public.agendamentos enable row level security;
alter table public.config enable row level security;

drop policy if exists clientes_ler on public.clientes;
create policy clientes_ler on public.clientes for select using (public.usuario_ativo());
drop policy if exists clientes_inserir on public.clientes;
create policy clientes_inserir on public.clientes for insert with check (public.tem_acesso('clientes'));
drop policy if exists clientes_alterar on public.clientes;
create policy clientes_alterar on public.clientes for update
  using (public.tem_acesso('clientes')) with check (public.tem_acesso('clientes'));
drop policy if exists clientes_excluir on public.clientes;
create policy clientes_excluir on public.clientes for delete using (public.tem_acesso('clientes'));

drop policy if exists agendamentos_acesso on public.agendamentos;
create policy agendamentos_acesso on public.agendamentos for all
  using (public.tem_acesso('agenda')) with check (public.tem_acesso('agenda'));

drop policy if exists config_ler on public.config;
create policy config_ler on public.config for select using (public.usuario_ativo());
drop policy if exists config_admin on public.config;
create policy config_admin on public.config for all
  using (public.eh_admin()) with check (public.eh_admin());

-- ---------------------------------------------------------------------
-- Conversas do WhatsApp e do Instagram.
-- Quem grava as mensagens é a função "robo" (supabase/functions/robo), com a chave de serviço;
-- os funcionários com a área "conversas" leem as conversas e mudam quem está atendendo.
-- ---------------------------------------------------------------------
-- Uma conversa por contato e canal. id = 'whatsapp:5544999990000' ou 'instagram:<id do Instagram>'.
create table if not exists public.conversas (
  id text primary key,
  canal text not null,
  contato text not null,
  nome text not null default '',
  cliente_id text,
  -- robo: o robô responde; humano: esperando ou em atendimento por um funcionário (robô calado);
  -- encerrada: atendimento terminado (se o cliente escrever de novo, o robô recomeça).
  atendimento text not null default 'robo',
  estado text not null default 'inicio',   -- etapa do roteiro do robô
  dados jsonb not null default '{}',       -- respostas que o cliente já deu no roteiro
  ultima_mensagem text not null default '',
  ultima_em timestamptz not null default now(),
  ultima_do_cliente_em timestamptz,        -- para a janela de 24 horas da Meta
  nao_lidas int not null default 0,
  criado_em timestamptz not null default now()
);
create index if not exists conversas_ultima_idx on public.conversas (ultima_em desc);

create table if not exists public.mensagens (
  id bigint generated always as identity primary key,
  conversa_id text not null references public.conversas (id) on delete cascade,
  direcao text not null,          -- entrada (do cliente) ou saida
  autor text not null default '', -- cliente, robo ou o nome do funcionário
  texto text not null default '',
  externo_id text unique,         -- id da mensagem na Meta (evita gravar duas vezes)
  erro text,                      -- preenchido se a Meta recusou o envio
  criado_em timestamptz not null default now()
);
create index if not exists mensagens_conversa_idx on public.mensagens (conversa_id, id);

alter table public.conversas enable row level security;
alter table public.mensagens enable row level security;

drop policy if exists conversas_ler on public.conversas;
create policy conversas_ler on public.conversas for select using (public.tem_acesso('conversas'));
drop policy if exists conversas_alterar on public.conversas;
create policy conversas_alterar on public.conversas for update
  using (public.tem_acesso('conversas')) with check (public.tem_acesso('conversas'));
drop policy if exists conversas_excluir on public.conversas;
create policy conversas_excluir on public.conversas for delete using (public.eh_admin());

drop policy if exists mensagens_ler on public.mensagens;
create policy mensagens_ler on public.mensagens for select using (public.tem_acesso('conversas'));

-- Funções usadas só pelo robô (chave de serviço).
-- Cliente cujo telefone tem o DDD e os 8 últimos dígitos do número que escreveu (com ou sem o 9).
create or replace function public.robo_cliente_por_telefone(p_ddd text, p_final text) returns text
language sql stable security definer set search_path = public
as $fn$
  select id from clientes
  where p_ddd ~ '^\d{2}$' and p_final ~ '^\d{8}$'
    and coalesce((dados ->> 'ativo')::boolean, true)
    and regexp_replace(coalesce(dados ->> 'telefone', ''), '\D', '', 'g') ~ (p_ddd || '9?' || p_final)
  order by atualizado_em desc
  limit 1
$fn$;

-- Próximo código de cliente (maior código numérico + 1, mantendo os zeros à esquerda se houver).
create or replace function public.robo_proximo_codigo_cliente() returns text
language sql stable security definer set search_path = public
as $fn$
  with cods as (
    select dados ->> 'codigo' as c from clientes where coalesce(dados ->> 'codigo', '') ~ '^\d{1,15}$'
  ), prox as (
    select ((select coalesce(max(c::bigint), 0) from cods) + 1)::text as n,
      case when exists (select 1 from cods where length(c) > 1 and left(c, 1) = '0')
        then (select max(length(c)) from cods) else 0 end as largura
  )
  select lpad(n, greatest(largura, length(n)), '0') from prox
$fn$;

revoke execute on function public.robo_cliente_por_telefone(text, text) from public, anon, authenticated;
revoke execute on function public.robo_proximo_codigo_cliente() from public, anon, authenticated;
grant execute on function public.robo_cliente_por_telefone(text, text) to service_role;
grant execute on function public.robo_proximo_codigo_cliente() to service_role;

-- ============================================================
-- FIM DO ARQUIVO. Se esta linha aparece no editor, o texto foi copiado inteiro.
-- ============================================================
