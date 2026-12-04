# Lộ trình TeamBoard — bài 15

Lộ trình chi tiết gốc: `../../notes-api/LO-TRINH.md`, mục bài 15. File này theo dõi riêng dự án TeamBoard.

Ký hiệu: `[ ]` chưa làm, `[~]` đang làm, `[x]` đã hoàn thành và có bằng chứng phù hợp.

## Các chặng

- [x] 1. Phân tích yêu cầu và system design ban đầu (đặc tả v1.1 và stack đã chốt; chưa triển khai sản phẩm).
- [~] 2. Thiết kế dữ liệu và hợp đồng API (đã soạn thiết kế phần 1–5; thực hành schema/migration/seed và kiểm chứng còn chờ code).
- [~] 3. Dựng frontend có cấu trúc và trải nghiệm sử dụng (có frontend/router/layout, component loading/empty/error và demo dev riêng; đã kiểm build/typecheck/responsive/tương tác, tiếp theo form/validation).
- [~] 4. Kết nối dữ liệu frontend–backend (đang làm luồng auth: có khung API, bảng users/sessions, hash mật khẩu, repository và token; chưa có endpoint hay nối frontend).
- [ ] 5. Đăng nhập thật trên trình duyệt và bảo mật web.
- [ ] 6. Nhóm, lời mời và phân quyền trong nghiệp vụ.
- [ ] 7. Kanban, cập nhật đồng thời và tính nhất quán.
- [ ] 8. Upload file và tích hợp ngoài.
- [ ] 9. Thông báo, xử lý nền và realtime.
- [ ] 10. Hiệu năng và system design khi có tải.
- [ ] 11. Kiểm thử toàn luồng và gỡ lỗi có phương pháp.
- [ ] 12. Đóng gói, triển khai và vận hành cả website.

## Chặng 1 — chia thành các phần nhỏ

1. Người dùng, vấn đề cần giải quyết và hành trình chính.
2. Phạm vi bản đầu và quy tắc nghiệp vụ.
3. Ma trận quyền, màn hình và các trạng thái chính.
4. Yêu cầu phi chức năng, quy mô và giả định.
5. Kiến trúc tổng thể, ranh giới module và kế hoạch tái sử dụng.
6. Rà lại đặc tả, quyết định/đánh đổi và tiêu chí hoàn thành.

Hoàn thành chặng 1 khi có đặc tả ngắn, danh sách màn hình, sơ đồ hệ thống, ma trận quyền và các quyết định có lý do. Chưa yêu cầu ERD hoặc hợp đồng endpoint chi tiết ở chặng này.

Đã hoàn thành ngày 2026-11-29 theo yêu cầu người học giao AI chuẩn bị toàn bộ. Đầu ra: [THIET-KE.md](THIET-KE.md), giải thích [CHANG-1.md](CHANG-1.md); bằng chứng kiểm tra tài liệu ghi ở [TIEN-DO.md](TIEN-DO.md). Chi tiết sáu phần phía trên là cách tổ chức tài liệu, không yêu cầu người học làm lại các phần đã chuẩn bị.

## Chặng 2 — thiết kế xong, còn thực hành

Đọc [CHANG-2.md](CHANG-2.md), [DU-LIEU.md](DU-LIEU.md), [TRANSACTION.md](TRANSACTION.md), [API.md](API.md) và [SEED-MIGRATION-KIEM-CHUNG.md](SEED-MIGRATION-KIEM-CHUNG.md). Đã soạn đủ thiết kế phần 1–5; chưa dựng database hoặc API thật. Chặng 2 giữ [~] tới khi có bằng chứng thực hành migration/seed, giữ dữ liệu cũ và kiểm quyền/transaction. Có thể bắt đầu chặng 3 khởi tạo theo luồng, đồng thời hoàn thành các yêu cầu thực hành này khi có module tương ứng.

## Nguyên tắc xuyên suốt

Chặng 3 bắt đầu tại [CHANG-3.md](CHANG-3.md): đã có cấu trúc, frontend, UI, router/layout và component phản hồi loading/empty/error. Đã kiểm build/typecheck, responsive/bàn phím, retry mô phỏng và loại trang demo khỏi bản build. Tiếp theo form/validation theo từng phần nhỏ, trước khi kết nối dữ liệu thật.

Hoàn thành từng luồng UI → API → database → kiểm chứng rồi mới mở rộng. Mỗi chặng ghi lại vấn đề, lựa chọn, bằng chứng và giới hạn; không đánh dấu xong chỉ vì đã sinh code.
