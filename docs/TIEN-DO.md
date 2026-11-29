# Tiến độ và bàn giao phiên

Cập nhật: 2026-11-29 (giờ Việt Nam).

## Bối cảnh và cách học

- Theo lộ trình Notes API đã hoàn thành bài 0–14; có nền tảng React/TypeScript.
- Trả lời tiếng Việt, giải thích trực tiếp, không liên hệ Zend.
- Ban đầu học từng phần; sau đó người học giao AI hoàn thiện toàn bộ chặng 1 và giải thích trong chat để tập trung thực hành fullstack. Không cần hỏi lại từng quyết định thiết kế thông thường trong phạm vi này.
- Các phương án trong THIET-KE.md do AI chọn theo ủy quyền, không ghi nhận giả rằng người học đã tự xác nhận từng chi tiết.

## Đã hoàn thành

- Tạo teamboard cạnh notes-api; AGENTS/README/lộ trình/tiến độ/đặc tả/bài học.
- Chặng 1: đặc tả v1.0 gồm phạm vi MVP, luồng/12 FR, nghiệp vụ, ma trận quyền, màn hình, 10 NFR, kiến trúc/module/auth, 10 quyết định, tái sử dụng và 14 kịch bản nghiệm thu.
- Đã rà tài liệu về quyền, trạng thái lưu trữ, phiên/CSRF, cạnh tranh và tính nhất quán; kiểm tra file/link tài liệu cục bộ. Đây là kiểm tra tài liệu, không phải test sản phẩm.

## Các lựa chọn cơ sở cần giữ khi tiếp tục

- Workspace là ranh giới quyền; mọi project trong nhóm dùng chung membership. Owner/admin/member/viewer theo workspace.
- MVP: tài khoản, nhóm/thành viên/lời mời copy link lab, project, task list, tìm/lọc/phân trang, lưu trữ/khôi phục và quyền.
- Member cùng sửa task, chỉ owner/admin quản lý project; admin không cấp admin/động owner.
- Một owner, chuyển sở hữu nguyên tử; rời/xóa/hạ viewer bỏ assignee, giữ tác giả.
- Lưu trữ thay hard delete, cha lưu trữ chặn ghi con; sửa project/task dùng version chống ghi đè.
- Một backend module và PostgreSQL/Drizzle; React/TypeScript/Tailwind; cookie session database + Origin/CSRF, không mặc định copy JWT/refresh.
- Proxy Caddy cùng origin /api khi deploy Kali; frontend dev ưu tiên proxy. Chưa chọn phiên bản/router/cache/form/test cụ thể.
- Đọc D-01…D-10 và quy tắc chi tiết trong THIET-KE.md trước khi code.

## Giới hạn hiện tại

- Chưa có frontend/backend/package.json/database/migration/build/test/deploy cho TeamBoard.
- Chưa đo hiệu năng, chưa có backup/restore TeamBoard; NFR là mục tiêu lab.
- Email lab chưa xác minh, không coi lời mời là cơ chế danh tính sẵn sàng public.
- Chưa git init hoặc chọn repo sau kiểm tra repo cha. Không thay đổi code/data/lộ trình Notes API.

## Tiếp theo

Chặng 2 chưa bắt đầu. Khi người học tiếp tục:
1. Đọc AGENTS.md, THIET-KE.md và tiến độ.
2. Thiết kế ERD/constraint/index cho tài khoản/phiên, workspace/membership/invitation, project/task.
3. Thiết kế transaction và cạnh tranh owner/membership/assignee, version và hợp đồng API/lỗi.
4. Giải thích từng phần, rồi mới khởi tạo ứng dụng khi tới bước triển khai phù hợp.
