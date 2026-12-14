-- Sync pulls come in pages. Before this, a device that had been away while more than 5000 tasks changed got the
-- first 5000 and the account's latest seq as its cursor, so it skipped the rest for good. Now a full page reports
-- the seq of its last row and more = true; the sync engine pulls again from there.
-- Same signature, grants and security as before (create or replace keeps them).

create or replace function public.cm_sync_pull(p_account uuid, p_since bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a public.accounts%rowtype;
  since bigint := greatest(coalesce(p_since, 0), 0);
  reset boolean := false;
  page constant int := 5000;
  page_rows jsonb;
  n int;
  last_seq bigint;
  more boolean;
begin
  select * into a from public.accounts where id = p_account;
  if not found then return null; end if;
  -- Asked for changes from the future (the server was restored) or older than the purged tombstones: start over.
  if since > a.sync_seq or (since > 0 and since < a.sync_purged_seq) then
    since := 0;
    reset := true;
  end if;
  -- One page of at most 5000 rows. A full page reports the seq of its last row, not the account's, with more = true,
  -- so the device asks again from there instead of skipping the rest. (since = 0 never fills a page: live tasks are
  -- capped at 3000 and a fresh start gets no tombstones, so a reset is always complete.)
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'at', t.at, 'dayOnly', t.day_only, 'done', t.done, 'doneAt', t.done_at,
           'source', t.source, 'ref', t.ref, 'createdAt', t.created_at, 'updatedAt', t.updated_at, 'deleted', t.deleted) order by t.seq), '[]'::jsonb),
         count(*), max(t.seq)
    into page_rows, n, last_seq
    from (select * from public.sync_tasks where account_id = p_account and seq > since and (since > 0 or not deleted) order by seq limit page) t;
  more := n >= page;
  return jsonb_build_object(
    'seq', case when more then last_seq else a.sync_seq end,
    'more', more,
    'reset', reset,
    'channel', public.cm_sync_channel(p_account),
    'tasks', page_rows,
    'timer', (select case when since = 0 or tm.seq > since then jsonb_build_object('data', tm.data, 'updatedAt', tm.updated_at) end
              from public.sync_timer tm where tm.account_id = p_account)
  );
end $$;
