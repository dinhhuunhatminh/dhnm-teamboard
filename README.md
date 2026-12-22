# TeamBoard

Dự án bài 15: website fullstack quản lý dự án và công việc nhóm, có nhiều workspace độc lập.

## Trạng thái

Đã hoàn thành đặc tả và thiết kế ban đầu của chặng 1. Chặng 2 đã soạn đủ thiết kế phần 1–5: dữ liệu, transaction/phiên/CSRF, hợp đồng API và kế hoạch seed/migration/kiểm chứng. Phần thực hành chặng 2 đang làm dần theo từng luồng. Chặng 4 đã xong luồng đăng ký/đăng nhập/đăng xuất từ database tới giao diện (bảng users/sessions, API auth, giới hạn tần suất, form gọi API thật, guard trang riêng tư), đã kiểm bằng test và trình duyệt thật. Các luồng nghiệp vụ (workspace, project, task, thành viên, lời mời) chưa triển khai; trang /workspaces còn là trang mẫu.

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
- [Hợp đồng API](docs/API.md): phần 4, 34 cặp method/path, request/response, lỗi và query; đã triển khai 4 endpoint auth và health, còn lại chưa.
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

Mở http://127.0.0.1:5173; dừng bằng Ctrl+C. Đường dẫn / chuyển tới /workspaces trong AppLayout có header/điều hướng; /login và /register dùng AuthLayout gọn ở giữa, URL khác vào trang 404 riêng. Trang riêng tư cần đăng nhập nên phải chạy cả backend và database (xem các mục bên dưới): chưa đăng nhập thì bị chuyển về /login. Vite chuyển tiếp /api sang backend ở http://127.0.0.1:3001. Cổng đang dùng thì lệnh báo lỗi, không tự đổi cổng.

Khi chạy dev, vào mục **Phát triển → Trạng thái giao diện** hoặc http://127.0.0.1:5173/dev/ui-states để xem loading/empty/error/có dữ liệu mẫu. Nút Thử lại mô phỏng tải 0,8 giây; không gửi request API. Route và menu minh họa không có trong bản build production; /workspaces không dùng dữ liệu mẫu này.

```bash
npm.cmd run typecheck:web
npm.cmd run build:web
npm.cmd run preview:web
```

typecheck kiểm TypeScript; build chạy typecheck rồi xuất apps/web/dist; preview xem bản đã build tại http://127.0.0.1:4173. Chạy test frontend bằng npm.cmd run test:web (xem bên dưới); test backend bằng npm.cmd run test:api. Phiên bản chính: React/react-dom 19.3.1, Vite 8.4.0, plugin React 6.3.0, TypeScript 7.0.2, Tailwind 4.3.5, CLI shadcn 4.23.1 và React Router 8.5.3; dependency được ghi chính xác trong package.json và lockfile. Xem CHANG-3 mục 8–12 để hiểu code hiện tại. /login và /register đã có form React Hook Form + Zod (validation phía client, submit hợp lệ chưa gọi API). Chạy test component bằng `npm.cmd run test:web` (Vitest + React Testing Library, 12 test cho hai form; chạy từ PowerShell/CMD). Bước tiếp theo là các màn hình nghiệp vụ hoặc nối API khi có backend.

shadcn dùng components.json trong apps/web và lưu mã tại src/components/ui. Khi cần thêm component, từ gốc teamboard chạy (ví dụ, chưa cần chạy ngay):

```bash
npm.cmd exec --workspace=@teamboard/web -- shadcn add input
```

Review source/dependency/lockfile sau mỗi lần thêm; không thêm toàn bộ component trước khi có nhu cầu.

## Database phát triển (chặng 4)

PostgreSQL chạy trong container riêng, không dùng bản cài trên Windows (cổng 5432) và không dùng chung với notes-api. Bí mật nằm ở `apps/api/.env` (đã gitignore, không có trong Git; máy mới tự tạo theo mẫu biến trong `compose.dev.yml`).

```bash
docker compose -f compose.dev.yml --env-file apps/api/.env up -d   # khởi động
docker compose -f compose.dev.yml --env-file apps/api/.env stop    # dừng, giữ dữ liệu
```

Kết nối từ máy này: 127.0.0.1 cổng 5433, role `teamboard_app`, database `teamboard_dev` và `teamboard_integration_test`. Chưa có bảng nghiệp vụ.

## Chạy backend (chặng 4, mới có khung và health)

Cần database đang chạy (mục trên) và `apps/api/.env` (mẫu biến ở `apps/api/.env.example`). Từ thư mục teamboard:

```bash
npm.cmd run dev:api       # chạy với tsx watch tại http://127.0.0.1:3001
npm.cmd run typecheck:api
npm.cmd run test:api      # gồm test tích hợp dùng database teamboard_integration_test
npm.cmd run build:api     # typecheck + tsc ra apps/api/dist
```

Database và migration (từ thư mục teamboard):

```bash
npm.cmd run db:generate --workspace=@teamboard/api   # sinh SQL migration mới từ schema (đọc kỹ file trong apps/api/drizzle trước khi chạy)
npm.cmd run db:migrate --workspace=@teamboard/api    # áp dụng lên teamboard_dev
npm.cmd run db:migrate:test --workspace=@teamboard/api  # áp dụng lên teamboard_integration_test
```

Hiện có `GET /api/health/live` và `GET /api/health/ready`, bảng `users`/`sessions`, repository auth và các middleware bảo vệ (Origin/CORS, JSON, cookie phiên, CSRF); và bốn endpoint auth (`POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/session`, `POST /api/auth/logout`); giới hạn tần suất theo IP (120 request/phút chung, 10/phút cho register+login, trừ health; chỉnh bằng `RATE_LIMIT_*` và `TRUST_PROXY` trong `.env`); chưa nối frontend hay có endpoint nghiệp vụ khác. Biến `TRUSTED_FRONTEND_ORIGINS` (mẫu trong `.env.example`) khai báo origin frontend được phép; để trống khi dev thì dùng cổng Vite. Thiếu hoặc sai cấu hình thì server thoát ngay với thông báo nêu tên biến.

## Test E2E (Playwright)

Đã cài @playwright/test và Chromium; chưa có bài test nào (tests/e2e còn trống). Chạy từ thư mục teamboard:

```bash
npm.cmd run test:e2e
```

Cấu hình ở playwright.config.ts, mặc định mở http://127.0.0.1:5173 nên cần frontend và backend đang chạy. Theo thiết kế E2E sẽ dùng database riêng teamboard_e2e_test (chưa tạo); webServer sẽ được thêm cùng bài test đầu tiên. Kết quả (test-results/, playwright-report/) đã được gitignore.

Code/bài học nền tảng ở ../notes-api/; lộ trình gốc ../notes-api/LO-TRINH.md. TeamBoard không dùng chung database/secret với Notes API.

Khi mở phiên Codex mới, mở thư mục teamboard, đọc AGENTS.md và các tài liệu được chỉ dẫn rồi tiếp tục từ TIEN-DO.md. Các tiêu chí sản phẩm chưa phải bằng chứng đã chạy thật.
