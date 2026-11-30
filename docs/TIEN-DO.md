# Tiến độ và bàn giao phiên

Cập nhật: 2026-11-30 (giờ Việt Nam).

## Bối cảnh và cách học

- Theo lộ trình Notes API đã hoàn thành bài 0–14; có nền tảng React/TypeScript.
- Trả lời tiếng Việt, giải thích trực tiếp, không liên hệ Zend.
- Ban đầu học từng phần; sau đó người học giao AI hoàn thiện toàn bộ chặng 1 và giải thích trong chat để tập trung thực hành fullstack. Không cần hỏi lại từng quyết định thiết kế thông thường trong phạm vi này.
- Các phương án trong THIET-KE.md do AI chọn theo ủy quyền, không ghi nhận giả rằng người học đã tự xác nhận từng chi tiết.
- Người học đã đọc tài liệu chặng 1 và chốt rõ bộ công cụ build/router/API/form/test; sẽ hỏi sâu khi triển khai tới từng phần. Muốn tự chạy Git và được giải thích lệnh.
- Tiếp tục soạn tài liệu chi tiết, chat tóm tắt ngắn để người học đọc lướt và hỏi thêm khi cần. Báo mốc commit/push khi xong nhóm thay đổi có ý nghĩa; không tự chạy commit/push.
- Người học đã đọc phần 3, trao đổi thuật ngữ transaction/actor/scope/version/archive/mutation/bootstrap; xác nhận coi phần 3 hoàn tất và yêu cầu sang phần tiếp theo. Không cần bắt đọc lại hoặc thi lại; vẫn giải thích thêm khi được hỏi.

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
- Người học đã báo hoàn tất thao tác Git cho phần 3–4; chưa xác minh lại remote trong lượt này. Phần 5 cần người học tự review/commit/push; không thay đổi code/data/lộ trình Notes API.

## Tiếp theo

Đã soạn đủ thiết kế phần 1–5: DU-LIEU.md v0.4, TRANSACTION.md v0.1, API.md v0.1 và SEED-MIGRATION-KIEM-CHUNG.md v0.1, cùng chỉ dẫn đọc CHANG-2.md. Người học đã đọc phần 3–4 và yêu cầu phần 5. Đây là thiết kế chưa triển khai/test thật.

Các lựa chọn phần 3:

- READ COMMITTED, transaction cùng connection; mọi mutation trong workspace khóa dòng workspace trước và kiểm lại phiên/quyền/cha, chấp nhận tuần tự hóa ghi trong một nhóm ở MVP. GET không giữ khóa này.
- Owner: partial unique chống 2 owner + transaction giữ ít nhất 1, chưa bảo vệ khỏi mọi SQL thủ công.
- Gỡ member/hạ viewer bỏ assignee kể cả task lưu trữ và tăng version, trong cùng transaction. Task có FK ghép khớp project/nhóm và assignee/membership.
- Invitation nhận/mời lại/hủy phối hợp khóa, check hạn với DB clock_timestamp sau chờ; consume + membership nguyên tử; lookup token trước khóa chỉ để định tuyến.
- Session hash-only cho credential cookie; bổ sung csrf_token ngẫu nhiên độc lập lưu trong session DB để trả lại khi reload, giữ ổn định nhiều tab. Origin allowlist + custom header/JSON + CSRF cho mutation đã login.
- Logout không hủy ngược request đã qua kiểm phiên; login khi browser có phiên hợp lệ trả 409 để logout trước khi đổi tài khoản. Mất response sau COMMIT không tự retry POST tạo dữ liệu.
- Đã rà liên kết file, code fences, mã kịch bản và tính nhất quán thiết kế. Chưa có test ứng dụng/SQL/browser để chạy.

Bước tiếp theo:

1. Đọc phần 5: phân biệt migration/seed/test; fixture demo 6 users/3 workspaces/8 memberships/3 projects/12 tasks, DB dev/demo/test riêng, migration giữ dữ liệu cũ, rollback lỗi và 12 nhóm kiểm chứng V-01–12. Tất cả chưa chạy.
2. Thiết kế chặng 2 đã đủ để triển khai. Giữ toàn chặng [~] vì yêu cầu thực hành schema/migration/seed, kiểm dữ liệu cũ/quyền/transaction chưa thực hiện; không thay bằng việc chỉ rà tài liệu.
3. Khi người học yêu cầu tiếp, bắt đầu chặng 3 bằng khởi tạo apps/web, apps/api, packages/contracts theo stack đã chốt; kiểm phiên bản tương thích. Dựng từng luồng UI/API/DB và hoàn thành phần thực hành chặng 2 khi có module tương ứng. Chưa cài dependency hoặc tạo database trong phần 5.
4. Mốc phần 5 phù hợp commit/push tài liệu. Người học tự chạy Git; không tự commit/push hoặc coi lời báo đã xong là xác minh remote mới.

Đầu ra phần 5: [SEED-MIGRATION-KIEM-CHUNG.md](SEED-MIGRATION-KIEM-CHUNG.md). Đã đồng bộ chỉ dẫn/trạng thái ở AGENTS, README, CHANG-2, LO-TRINH, DU-LIEU và API. Chỉ kiểm tính toàn vẹn tài liệu; chưa có test sản phẩm hoặc số liệu hiệu năng.
