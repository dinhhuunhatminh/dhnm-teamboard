# TeamBoard

Dự án bài 15: website fullstack quản lý dự án và công việc nhóm, có nhiều workspace độc lập.

## Trạng thái

Đã hoàn thành đặc tả và thiết kế ban đầu của chặng 1. Chặng 2 đã soạn đủ thiết kế phần 1–5: dữ liệu, transaction/phiên/CSRF, hợp đồng API và kế hoạch seed/migration/kiểm chứng. Phần thực hành chặng 2 còn chờ triển khai. Chưa có mã ứng dụng, thư viện, database hoặc lệnh chạy/test.

Bản đầu tập trung login, workspace/thành viên/lời mời, project, task list và quyền. Kanban/file/thông báo/realtime phát triển sau. Thiết kế cơ sở: React/TypeScript/Tailwind, Node/Express, PostgreSQL/Drizzle, phiên cookie database, proxy Caddy.

Bộ công cụ đã chốt: Vite; React Router (Declarative); TanStack Query + fetch wrapper; React Hook Form + Zod/resolvers; Vitest + React Testing Library/user-event/jsdom; Playwright. Backend dev/build bằng tsx/tsc. Xem mục 8.5 của đặc tả để biết vai trò; phiên bản sẽ kiểm tra khi khởi tạo.

## Đọc tài liệu

- [Hướng dẫn AI](AGENTS.md): cách làm việc và tài liệu cần đọc.
- [Tiến độ](docs/TIEN-DO.md): đã làm, giới hạn, bước tiếp theo.
- [Đặc tả v1.1](docs/THIET-KE.md): nguồn yêu cầu/thiết kế chính, gồm bảng Technology stack đã chốt.
- [Giải thích chặng 1](docs/CHANG-1.md): cách hiểu các quyết định.
- [Bài học chặng 2](docs/CHANG-2.md): dữ liệu và hợp đồng API, học từng phần.
- [Thiết kế dữ liệu](docs/DU-LIEU.md): v0.4, ERD logic, cột/ràng buộc/index bảy bảng và CSRF token phiên; chưa chạy database.
- [Transaction và phiên](docs/TRANSACTION.md): phần 3, luồng ghi dữ liệu, khóa/cạnh tranh, session/CSRF và kịch bản kiểm chứng.
- [Hợp đồng API](docs/API.md): phần 4, 34 cặp method/path, request/response, lỗi và query; chưa triển khai endpoint.
- [Seed, migration và kiểm chứng](docs/SEED-MIGRATION-KIEM-CHUNG.md): phần 5, dữ liệu mẫu, nâng cấp DB giữ dữ liệu cũ và điều kiện nghiệm thu; chưa có script chạy được.
- [Lộ trình](docs/LO-TRINH.md): 12 chặng bài 15.

Code/bài học nền tảng ở ../notes-api/; lộ trình gốc ../notes-api/LO-TRINH.md. TeamBoard không dùng chung database/secret với Notes API.

Khi mở phiên Codex mới, mở thư mục teamboard, đọc AGENTS.md và các tài liệu được chỉ dẫn rồi tiếp tục từ TIEN-DO.md. Các tiêu chí sản phẩm chưa phải bằng chứng đã chạy thật.
