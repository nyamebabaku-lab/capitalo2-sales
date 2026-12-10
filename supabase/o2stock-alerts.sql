-- Turns on the SMS / WhatsApp alert job (the messages table is in migrations/0001_o2stock.sql).
-- Apply once the mNotify / WhatsApp accounts are ready. Needs pg_cron + pg_net and two Vault secrets:
-- o2stock_fn_url (https://<ref>.supabase.co/functions/v1) and o2stock_hook_secret (same as the O2STOCK_HOOK_SECRET function secret).
-- Every 10 minutes (the function itself skips quiet hours). The hook secret lives in Vault as o2stock_hook_secret.
select cron.schedule('o2stock-alerts', '*/10 * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'o2stock_fn_url') || '/o2stock-alerts',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-hook-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'o2stock_hook_secret')),
    body := '{}'::jsonb)
$$);
