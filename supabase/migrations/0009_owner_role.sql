-- Super admin ("owner"): one per organization. Only the owner can edit the website and manage Admins.
alter table public.memberships drop constraint memberships_role_check;
alter table public.memberships add constraint memberships_role_check check (role in ('owner','org_admin','event_manager','viewer'));

-- the first admin of each organization becomes its super admin
update public.memberships m set role = 'owner'
from (select distinct on (org_id) org_id, user_id from public.memberships where role = 'org_admin' order by org_id, created_at) f
where m.org_id = f.org_id and m.user_id = f.user_id
  and not exists (select 1 from public.memberships o where o.org_id = m.org_id and o.role = 'owner');
