# TeamBoard

Dự án bài 15: website fullstack quản lý dự án và công việc nhóm, có nhiều workspace độc lập.

## Trạng thái

Đã hoàn thành đặc tả và thiết kế ban đầu của chặng 1. Chặng 2 đã soạn đủ thiết kế phần 1–5: dữ liệu, transaction/phiên/CSRF, hợp đồng API và kế hoạch seed/migration/kiểm chứng. Phần thực hành chặng 2 còn chờ triển khai. Chặng 3 đã có npm workspaces, frontend React/Vite/TypeScript, Tailwind và shadcn/ui với Button mẫu; đã kiểm typecheck/build và thao tác bàn phím trên trình duyệt. Backend, database và các tính năng nghiệp vụ chưa triển khai.

Bản đầu tập trung login, workspace/thành viên/lời mời, project, task list và quyền. Kanban/file/thông báo/realtime phát triển sau. Thiết kế cơ sở: React/TypeScript/Tailwind, Node/Express, PostgreSQL/Drizzle, phiên cookie database, proxy Caddy.

Bộ công cụ đã chốt: Vite; React Router (Declarative); TanStack Query + fetch wrapper; React Hook Form + Zod/resolvers; shadcn/ui cho component giao diện; Vitest + React Testing Library/user-event/jsdom; Playwright. Backend dev/build bằng tsx/tsc. Xem mục 8.5 của đặc tả để biết vai trò; phiên bản kiểm tra theo từng bước tích hợp.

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
- [Bài học chặng 3](docs/CHANG-3.md): cây thư mục đã tạo, vai trò từng phần và bước khởi tạo tiếp theo.

## Kiểm tra cấu hình workspace

Môi trường đã kiểm: Node v24.14.0, npm 11.9.0. Trong thư mục teamboard:

```bash
node --version
npm.cmd --version
npm.cmd pkg get name --workspaces
```

Lệnh cuối liệt kê @teamboard/web, @teamboard/api và @teamboard/contracts. Dùng npm.cmd để tránh npm.ps1 bị chặn trong PowerShell; CMD có thể dùng npm.

## Chạy frontend

Từ thư mục teamboard, cài dependency bằng lockfile khi mới clone hoặc cần cài lại:

```bash
npm.cmd ci
```

Máy đã có node_modules sau bước khởi tạo thì chỉ cần:

```bash
npm.cmd run dev:web
```

Mở http://127.0.0.1:5173; dừng bằng Ctrl+C. Trang hiện có tiêu đề, mô tả và Button mẫu “Kiểm tra giao diện”; bấm nút sẽ hiện phản hồi local, chưa gọi API. Cổng đang dùng thì lệnh báo lỗi, không tự đổi cổng.

```bash
npm.cmd run typecheck:web
npm.cmd run build:web
npm.cmd run preview:web
```

typecheck kiểm TypeScript; build chạy typecheck rồi xuất apps/web/dist; preview xem bản đã build tại http://127.0.0.1:4173. Chưa có script test/backend. Phiên bản chính: React/react-dom 19.3.1, Vite 8.4.0, plugin React 6.3.0, TypeScript 7.0.2, Tailwind 4.3.5 và CLI shadcn 4.23.1; dependency được ghi chính xác trong package.json và lockfile. Xem CHANG-3 mục 8–9 để hiểu file khởi động và tích hợp UI. Router/form sẽ làm ở bước sau.

shadcn dùng components.json trong apps/web và lưu mã tại src/components/ui. Khi cần thêm component, từ gốc teamboard chạy (ví dụ, chưa cần chạy ngay):

```bash
npm.cmd exec --workspace=@teamboard/web -- shadcn add input
```

Review source/dependency/lockfile sau mỗi lần thêm; không thêm toàn bộ component trước khi có nhu cầu.

Code/bài học nền tảng ở ../notes-api/; lộ trình gốc ../notes-api/LO-TRINH.md. TeamBoard không dùng chung database/secret với Notes API.

Khi mở phiên Codex mới, mở thư mục teamboard, đọc AGENTS.md và các tài liệu được chỉ dẫn rồi tiếp tục từ TIEN-DO.md. Các tiêu chí sản phẩm chưa phải bằng chứng đã chạy thật.
