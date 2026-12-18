-- Έξοδα: αποδείξεις, λογαριασμοί, τιμολόγια — με σκανάρισμα
-- Φωτογραφία/PDF στο bucket health-docs (φάκελος receipts/), ανάγνωση από Claude.

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id) on delete cascade,
  member_id uuid references public.members(id) on delete set null,  -- για ποιον (κενό = σπίτι)
  kind text default 'απόδειξη' check (kind in ('απόδειξη','λογαριασμός','τιμολόγιο','άλλο')),
  category text default 'σούπερ μάρκετ',  -- σούπερ μάρκετ, ρεύμα, νερό, τηλέφωνο & internet, καύσιμα, υγεία, παιδί, σπίτι, φαγητό έξω, ρούχα, αυτοκίνητο, ταξίδια, άλλο
  store text,                            -- κατάστημα ή πάροχος
  store_vat text,                        -- ΑΦΜ εκδότη
  doc_date date default current_date,    -- ημερομηνία απόδειξης / έκδοσης
  total numeric,                         -- πληρωτέο σύνολο €
  vat numeric,                           -- ΦΠΑ €
  payment text,                          -- κάρτα, μετρητά, πάγια εντολή
  -- λογαριασμοί
  due_date date,                         -- λήξη πληρωμής
  paid boolean default true,
  period_from date, period_to date,
  consumption numeric, consumption_unit text,   -- π.χ. 377 kWh, 12 m³
  account_no text,                       -- αριθμός παροχής / σύνδεσης
  -- φορολογικά
  tax_relevant boolean default false,    -- ιατρικά κ.λπ. για τη φορολογική δήλωση
  -- αρχείο & ανάγνωση
  storage_path text,                     -- φωτογραφία/PDF (bucket health-docs)
  qr_url text,                           -- σύνδεσμος QR ηλεκτρονικής απόδειξης (myDATA πάροχος)
  mark text,                             -- ΜΑΡΚ ΑΑΔΕ: μοναδικός, για να μη μπαίνει η ίδια απόδειξη δύο φορές
  processed boolean default false,       -- διαβάστηκε από Claude;
  confidence text,                       -- υψηλή, μέτρια, χαμηλή
  notes text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.expense_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id) on delete cascade,
  expense_id uuid not null references public.expenses(id) on delete cascade,
  name text not null,                    -- όπως γράφει η απόδειξη
  name_clean text,                       -- καθαρό όνομα (π.χ. «Γάλα φρέσκο 1L»)
  qty numeric, unit text,
  unit_price numeric,
  price numeric,                         -- σύνολο γραμμής €
  category text,                         -- κατηγορία λίστας αγορών
  shopping_item_id uuid references public.shopping_items(id) on delete set null,
  created_at timestamptz default now()
);

do $$
declare t text;
begin
  foreach t in array array['expenses','expense_items'] loop
    execute format('drop trigger if exists %I_owner on public.%I', t, t);
    execute format('create trigger %I_owner before insert on public.%I for each row execute function public.fill_owner()', t, t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "owner_all" on public.%I', t);
    execute format('create policy "owner_all" on public.%I for all to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))', t);
    execute format('create index if not exists %I on public.%I (owner_id)', t || '_owner_idx', t);
  end loop;
end $$;

create unique index if not exists expenses_mark_uq on public.expenses (owner_id, mark) where mark is not null;
create index if not exists expenses_date_idx on public.expenses (owner_id, doc_date desc);
create index if not exists expense_items_exp_idx on public.expense_items (expense_id);
create index if not exists expense_items_shop_idx on public.expense_items (shopping_item_id);
create index if not exists expenses_member_idx on public.expenses (member_id);
drop trigger if exists expenses_touch on public.expenses;
create trigger expenses_touch before update on public.expenses for each row execute function public.touch_updated();

grant select, insert, update, delete on public.expenses, public.expense_items to authenticated;
revoke all on public.expenses, public.expense_items from anon;
revoke truncate, references, trigger on public.expenses, public.expense_items from authenticated;
