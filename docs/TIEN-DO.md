# Tiến độ và bàn giao phiên

Cập nhật: 2026-11-29 (giờ Việt Nam).

## Bối cảnh và cách học

- Theo lộ trình Notes API đã hoàn thành bài 0–14; có nền tảng React/TypeScript.
- Trả lời tiếng Việt, giải thích trực tiếp, không liên hệ Zend.
- Ban đầu học từng phần; sau đó người học giao AI hoàn thiện toàn bộ chặng 1 và giải thích trong chat để tập trung thực hành fullstack. Không cần hỏi lại từng quyết định thiết kế thông thường trong phạm vi này.
- Các phương án trong THIET-KE.md do AI chọn theo ủy quyền, không ghi nhận giả rằng người học đã tự xác nhận từng chi tiết.
- Người học đã đọc tài liệu chặng 1 và chốt rõ bộ công cụ build/router/API/form/test; sẽ hỏi sâu khi triển khai tới từng phần. Muốn tự chạy Git và được giải thích lệnh.
- Tiếp tục soạn tài liệu chi tiết, chat tóm tắt ngắn để người học đọc lướt và hỏi thêm khi cần. Báo mốc commit/push khi xong nhóm thay đổi có ý nghĩa; không tự chạy commit/push.

## Đã hoàn thành

- Tạo teamboard cạnh notes-api; AGENTS/README/lộ trình/tiến độ/đặc tả/bài học.
- Chặng 1: đặc tả v1.0 gồm phạm vi MVP, luồng/12 FR, nghiệp vụ, ma trận quyền, màn hình, 10 NFR, kiến trúc/module/auth, 10 quyết định, tái sử dụng và 14 kịch bản nghiệm thu.
- Đã rà tài liệu về quyền, trạng thái lưu trữ, phiên/CSRF, cạnh tranh và tính nhất quán; kiểm tra file/link tài liệu cục bộ. Đây là kiểm tra tài liệu, không phải test sản phẩm.
- Đặc tả v1.1 bổ sung mục 8.5 Technology stack, ghi nhận bộ công cụ được người học chốt; chưa cài thư viện.
- Rà kết thúc chặng 1 sau khi chốt stack: đủ phạm vi/luồng, quy tắc, quyền, màn hình, NFR, kiến trúc/module, công cụ, tái sử dụng và tiêu chí nghiệm thu. Không có điểm thiếu ngăn bắt đầu chặng 2.
- Cache frontend TanStack Query làm ở chặng 4; realtime chặng 9; cache server/Redis chỉ cân nhắc theo nhu cầu và số đo chặng 10. Chưa chọn thư viện realtime hoặc thêm Redis.
- Theo log người học gửi: đã khởi tạo repo riêng, commit đầu c38f82f và push main thành công lên https://github.com/dinhhuunhatminh/dhnm-teamboard. Đây là bằng chứng do người học cung cấp, không phải xác minh remote mới trong lượt cập nhật này.

## Các lựa chọn cơ sở cần giữ khi tiếp tục

- Workspace là ranh giới quyền; mọi project trong nhóm dùng chung membership. Owner/admin/member/viewer theo workspace.
- MVP: tài khoản, nhóm/thành viên/lời mời copy link lab, project, task list, tìm/lọc/phân trang, lưu trữ/khôi phục và quyền.
- Member cùng sửa task, chỉ owner/admin quản lý project; admin không cấp admin/động owner.
- Một owner, chuyển sở hữu nguyên tử; rời/xóa/hạ viewer bỏ assignee, giữ tác giả.
- Lưu trữ thay hard delete, cha lưu trữ chặn ghi con; sửa project/task dùng version chống ghi đè.
- Một backend module và PostgreSQL/Drizzle; React/TypeScript/Tailwind; cookie session database + Origin/CSRF, không mặc định copy JWT/refresh.
- Proxy Caddy cùng origin /api khi deploy Kali; frontend dev ưu tiên proxy.
- Đã chốt: Vite, React Router Declarative, TanStack Query + fetch wrapper, React Hook Form + Zod/@hookform/resolvers; Vitest cho unit/integration, React Testing Library + user-event + jsdom cho component, Playwright cho E2E; tsx/tsc backend. Phiên bản kiểm tra khi khởi tạo.
- Đọc D-01…D-10 và quy tắc chi tiết trong THIET-KE.md trước khi code.

## Giới hạn hiện tại

- Chưa có frontend/backend/package.json/database/migration/build/test/deploy cho TeamBoard.
- Chưa đo hiệu năng, chưa có backup/restore TeamBoard; NFR là mục tiêu lab.
- Email lab chưa xác minh, không coi lời mời là cơ chế danh tính sẵn sàng public.
- Repo đã có và tài liệu đầu tiên đã push theo log người học. Các cập nhật sau commit đó cần người học tự review/commit/push; không thay đổi code/data/lộ trình Notes API.

## Tiếp theo

Đã soạn DU-LIEU.md v0.3 mục 6–7 và CHANG-2.md phần 2A–2B: cột/kiểu/constraint/index cơ sở bảy bảng. Owner ở membership: partial unique tối đa một + transaction ứng dụng giữ ít nhất một, SQL trực tiếp có thể tạo 0. Task có workspace_id cùng FK ghép tới project và membership assignee; role vẫn kiểm nghiệp vụ. Invitation có status pending/accepted/revoked/expired và partial unique pending; thời gian trôi không tự đổi status. Đây là thiết kế chưa chạy, không phải schema đã kiểm chứng hoặc ghi nhận người học hiểu từng chi tiết.

1. Báo mốc Git sau thiết kế bảy bảng để người học tự review/commit/push. Chưa ghi nhận commit/push mới nếu chưa có log xác nhận.
2. Phần 3: hoàn thiện khóa/cạnh tranh owner/membership/assignee, version, invitation và phiên/CSRF; metadata CSRF chưa chốt.
3. Sau đó hợp đồng API/lỗi, kế hoạch seed/migration và kiểm chứng. Chưa tạo API.md vì chưa tới phần hợp đồng.
4. Chưa khởi tạo ứng dụng, cài dependency hoặc dựng database. Không đánh dấu hoàn thành chặng 2.
