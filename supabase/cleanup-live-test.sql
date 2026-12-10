-- Removes the throwaway live-test data of 2026-12-10 (Test Owner 0209990301, Test Manager 0209990302,
-- shops T-S1/T-S2, their sale, deposit, photo and settings) so the real first-time set-up can run.
-- Only o2stock data exists at this point; nothing of other apps is touched.
delete from o2stock.sales; delete from o2stock.deposits; delete from o2stock.moves; delete from o2stock.messages;
delete from o2stock.shops where id in ('T-S1', 'T-S2');
delete from o2stock.staff where data->>'phone' in ('0209990301', '0209990302');
delete from o2stock.settings;
delete from storage.objects where bucket_id = 'o2stock';
delete from auth.users where email in ('0209990301@phone.o2stock.app', '0209990302@phone.o2stock.app');
select o2stock.owner_exists() as owner_still_exists;
