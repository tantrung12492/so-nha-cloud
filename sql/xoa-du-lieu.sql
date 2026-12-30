-- KHÔNG HOÀN TÁC ĐƯỢC. Chạy trong Supabase > SQL Editor, SAU khi đã deploy code mới.
begin;
delete from sonha.post_queue;     -- hàng đợi đăng FB
delete from sonha.listings;       -- toàn bộ sản phẩm
drop table if exists sonha.leads; -- toàn bộ tab Data
commit;
-- Xong thì vào app bấm "Dọn ảnh" để xoá ảnh mồ côi.
