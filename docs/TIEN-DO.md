# Tiến độ và bàn giao phiên

Cập nhật: 2026-12-01 (giờ Việt Nam).

## Bối cảnh và cách học

- Theo lộ trình Notes API đã hoàn thành bài 0–14; có nền tảng React/TypeScript.
- Trả lời tiếng Việt, giải thích trực tiếp, không liên hệ Zend.
- Ban đầu học từng phần; sau đó người học giao AI hoàn thiện toàn bộ chặng 1 và giải thích trong chat để tập trung thực hành fullstack. Không cần hỏi lại từng quyết định thiết kế thông thường trong phạm vi này.
- Các phương án trong THIET-KE.md do AI chọn theo ủy quyền, không ghi nhận giả rằng người học đã tự xác nhận từng chi tiết.
- Người học đã đọc tài liệu chặng 1 và chốt rõ bộ công cụ build/router/API/form/test; sẽ hỏi sâu khi triển khai tới từng phần. Muốn tự chạy Git và được giải thích lệnh.
- Tiếp tục soạn tài liệu chi tiết, chat tóm tắt ngắn để người học đọc lướt và hỏi thêm khi cần. Báo mốc commit/push khi xong nhóm thay đổi có ý nghĩa; không tự chạy commit/push.
- Người học đã đọc phần 3, trao đổi thuật ngữ transaction/actor/scope/version/archive/mutation/bootstrap; xác nhận coi phần 3 hoàn tất và yêu cầu sang phần tiếp theo. Không cần bắt đọc lại hoặc thi lại; vẫn giải thích thêm khi được hỏi.
- Ngày 2026-12-01, người học đã trao đổi useState/useEffect và báo kiểm UI states xong. Yêu cầu cho các bước sau: code giao diện xong phải mở đúng trang hiển thị để xem ngay, giữ server phục vụ việc thử; được dừng server TeamBoard dư thừa đã xác minh. Đã ghi quy tắc vào AGENTS.md; bước tiếp theo vẫn là form/validation, chưa triển khai trong lượt cập nhật sở thích này.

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

- Đã có frontend/router/layout, component loading/empty/error và trang /dev/ui-states chỉ trong dev; backend/contracts mới có khung. Chưa có auth guard/form, Query/API, database/migration/test nghiệp vụ hoặc cấu hình deploy thực thi. Có smoke layout/UI bằng script tạm, chưa có suite test trong repo.
- Chưa đo hiệu năng, chưa có backup/restore TeamBoard; NFR là mục tiêu lab.
- Email lab chưa xác minh, không coi lời mời là cơ chế danh tính sẵn sàng public.
- Người học đã báo hoàn tất Git phần 3–4, phần 5 và sau đó push mốc khởi tạo/workspaces/frontend/Tailwind/shadcn. Đây là xác nhận từ người học, không phải kiểm remote mới. Các thay đổi router hiện tại chưa commit/push; người học tự chạy Git. Không thay đổi code/data/lộ trình Notes API.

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

1. Người học đã đọc lướt phần 5 và thấy phù hợp, đã báo hoàn tất Git. Kế hoạch fixture/migration và V-01–12 vẫn chưa thực thi.
2. Thiết kế chặng 2 đã đủ để triển khai. Giữ toàn chặng [~] vì yêu cầu thực hành schema/migration/seed, kiểm dữ liệu cũ/quyền/transaction chưa thực hiện; không thay bằng việc chỉ rà tài liệu.
3. Người học yêu cầu tạo cấu trúc thư mục trước: đã tạo apps/web, apps/api, packages/contracts, tests/e2e và deploy; có .gitkeep để lưu thư mục rỗng trong Git. Bài học mới CHANG-3.md mô tả vai trò và hướng phụ thuộc; chưa cài dependency hoặc tạo database.
4. Người học yêu cầu làm từng phần nhỏ: đã kiểm Node v24.14.0/npm 11.9.0, cấu hình workspace gốc và ba package @teamboard/web, @teamboard/api, @teamboard/contracts. Sinh lockfile offline, không cài dependency/chạy lifecycle script. npm.ps1 bị chặn nên dùng npm.cmd, không đổi Execution Policy.
5. Đã khởi tạo frontend theo yêu cầu tiếp: React/react-dom 19.3.1, Vite 8.4.0, @vitejs/plugin-react 6.3.0, TypeScript 7.0.2, @types/node 24.19.4, @types/react 19.3.3 và @types/react-dom 19.3.0. Đối chiếu Vite/template chính thức và metadata engines/peer qua npm registry trước khi cài; npm ls xác nhận dependency không lỗi. Dùng bản chính xác trong package.json, một lockfile gốc.
6. File mới: index.html → src/main.tsx → src/app/App.tsx và src/styles/global.css; vite.config.ts cùng ba tsconfig. App chỉ có tiêu đề/mô tả. Đã bỏ .gitkeep ở app/styles khi có code. Thêm dev:web/typecheck:web/build:web/preview:web tại gốc, script tương ứng tại web; backend/contracts chưa có script/source.
7. Kiểm thực tế: npm.cmd run build:web exit 0, bao gồm hai lệnh tsc --noEmit cho browser và vite.config.ts; Vite build sinh dist thành công. Dev server chạy 127.0.0.1:5173; trình duyệt render h1 TeamBoard, mô tả tiếng Việt, CSS đúng, không có Vite error overlay. Chưa có test tự động cho nghiệp vụ. Server kiểm thử đã được dừng sau smoke; người học tự chạy dev:web theo README.
8. Người học bổ sung shadcn/ui và yêu cầu cài cùng Tailwind: đã cài tailwindcss/@tailwindcss/vite 4.3.5, shadcn CLI 4.23.1, cấu hình new-york/neutral/Radix và CSS variables. Đã có components.json, alias @/* → ./src/* cho TypeScript và Vite, lib/utils.ts re-export cn. CLI chính thức sinh components/ui/button.tsx, chỉnh import cn qua alias local; dependency chính xác và một lockfile gốc. Đã bỏ marker rỗng ở ui/lib.
9. App có Button kiểm tích hợp và phản hồi local; không có API hoặc chức năng nghiệp vụ. npm.cmd run build:web (gồm typecheck) đạt, npm ls không lỗi. Preview browser: Button cao 36px, màu theo token, main padding 32px; Tab focus có ring 3px, Enter hiện “Nút bấm hoạt động.”, không có console error/warning. Đây là smoke thủ công, chưa có suite test tự động. Preview kiểm thử đã dừng.
10. Người học đã đọc phân tích cây thư mục, cva/variants của Button và báo push xong mốc khởi tạo. Theo yêu cầu tiếp từng phần, đã cài react-router 8.5.3 chính xác sau đối chiếu docs/engines/peerDependencies; dùng Declarative mode, không có data loaders.
11. main.tsx bọc BrowserRouter, App.tsx gọi AppRouter ở app/router.tsx. / → /workspaces bằng Navigate replace; /login, /register, /workspaces là trang mẫu trong features; * là app/pages/NotFoundPage. Đã bỏ .gitkeep ở auth/workspaces. Các Button asChild bọc Link, render thẻ a; bỏ state/nút demo cũ khỏi App. Chưa có layout chung, auth guard, form, session hoặc dữ liệu thật.
12. Kiểm thực tế: build:web/typecheck đạt; npm ls không lỗi. Preview browser kiểm root redirect, Tab/Enter từ workspace sang login, click register giữ nguyên performance.timeOrigin (không tải lại document), Back/Forward, reload register, truy cập URL login trực tiếp, URL lạ vào 404 và link quay về workspace. Không có console error/warning ở các trang đã kiểm; đã dừng preview của lượt này, không đụng dev server của người học. Đây là smoke thủ công, chưa thêm suite test.
13. Người học đã hiểu router/Link và yêu cầu tiếp: tạo app/layouts/AppLayout.tsx (header, đăng nhập, NavLink Workspace, sidebar desktop/nav trên mobile) và AuthLayout.tsx (khung auth max-w-md). Hai layout route không path trong router.tsx, render trang con qua Outlet; 404 vẫn độc lập. Các page con đổi main sang section có aria-labelledby để không lồng main; layout giữ padding và một main. Có skip link và NavLink aria-current tự động. Chưa có auth/session hoặc bảo vệ route.
14. Kiểm: build:web/typecheck đạt. Công cụ browser tích hợp bị treo lúc chụp ảnh nên dùng Playwright 1.65.1 qua npm cache tạm, launch Chrome headless riêng; không thêm Playwright vào package/lockfile dự án. Script tạm và screenshot nằm TEMP/teamboard-layout-*. Kiểm đạt ở 1280x800 và 360x800: không tràn ngang, sidebar đúng vị trí, một main, active NavLink, Tab/Enter skip link focus main; chuyển login/register giữ DOM main của AuthLayout, reload register và 404 quay về workspace đúng; không có pageerror/console.error. Đã xem ảnh workspace mobile và auth desktop. Chưa có suite CI/E2E trong repo; đã dừng preview dùng kiểm, không dừng server của người học.
15. Người học đã hiểu layout/NavLink và yêu cầu tiếp: tạo components/feedback/{LoadingState,EmptyState,ErrorState}. Props chỉ cho nội dung và callback/action; các component không fetch hoặc quyết định quyền. Loading dùng role=status và motion-safe spinner; empty có action tùy chọn, error role=alert và retry tùy chọn, không hiển thị raw Error.
16. Có app/pages/UiStatesPage.tsx, route /dev/ui-states và menu Phát triển chỉ khi import.meta.env.DEV. Radio chọn loading/empty/error/success, danh sách 2 workspace gắn nhãn mẫu. Retry giả lập 800ms bằng timer có cleanup khi đổi trạng thái/unmount; không API/DB. /workspaces không thay bằng dữ liệu giả. Không thêm dependency hoặc thay package/lockfile trong bước UI state.
17. Kiểm đạt: build:web/typecheck; Playwright tạm ngoài repo qua Chrome headless tại 1280/360px kiểm đủ 4 trạng thái, retry bằng Enter, chuyển empty trong lúc retry không bị timer cũ ghi đè, reduced-motion không quay spinner, không tràn ngang, không request /api hoặc lỗi browser. Bản preview production: /dev/ui-states vào 404, menu dev không xuất hiện ở workspace. Đã xem ảnh lỗi mobile. Script/ảnh ở TEMP/teamboard-ui-states-*, chưa tạo suite CI trong repo. Dùng dev server có sẵn của người học để kiểm; chỉ dừng preview do lượt này tạo.
18. Người học yêu cầu làm form: đã cài chính xác react-hook-form 7.92.0, zod 4.6.7, @hookform/resolvers 7.0.10 (peer zod ^3.25 || ^4, react-hook-form ^7.55 đạt) và thêm shadcn input, label (đã đổi import cn sang @/lib/utils như button). File mới: features/auth/schemas.ts (loginSchema, registerSchema theo API.md mục 5: email trim/lowercase ≤254, mật khẩu đăng ký 8–128 không trim, login 1–128, confirmPassword chỉ ở frontend), features/auth/components/TextField.tsx (label + input + lỗi gần field, aria-invalid/aria-describedby), LoginPage và RegisterPage dùng useForm + zodResolver, noValidate để Zod quyết định thông báo.
19. Submit hợp lệ hiện chỉ hiện thông báo "chưa kết nối API", không giả đăng nhập/đăng ký; chưa có chống gửi lặp, lỗi backend (409 EMAIL_TAKEN, 401 INVALID_CREDENTIALS) hay chuyển trang vì cần API ở chặng 4.
20. Kiểm đạt: build:web (typecheck + vite build) đạt; trình duyệt thật tại /register: nhập sai hiện đủ 3 lỗi gắn đúng field và focus nhảy tới ô lỗi đầu; nhập email viết hoa/có khoảng trắng + mật khẩu khớp thì hiện thông báo hợp lệ; /login render, không có console error/warning. Chưa kiểm responsive 360px cho form, chưa có test component (Vitest/RTL). Dev server TeamBoard đã khởi động nền ở 127.0.0.1:5173 để người học xem.
21. Test component cho hai form (người học đồng ý làm): cài chính xác vitest 5.1.2, jsdom 29.1.1, @testing-library/react 16.3.3, @testing-library/dom 10.4.2 (peer của RTL), user-event 14.6.14, jest-dom 8.0.0. jsdom 30/31 yêu cầu Node ≥24.15 trong khi máy có 24.14.0 nên chọn 29.1.1 (engines ≥24.0.0). Cấu hình `test` trong vite.config.ts (import defineConfig từ vitest/config, environment jsdom, setupFiles src/test/setup.ts đăng ký jest-dom và cleanup thủ công vì không bật globals). Script `test` ở web và `test:web` ở gốc.
22. Có 12 test trong LoginPage.test.tsx (5) và RegisterPage.test.tsx (7): form trống, email sai, mật khẩu ngắn/dài, nhập lại không khớp, không trim mật khẩu, email hoa/khoảng trắng hợp lệ, thông báo bị xóa khi sửa, aria-invalid/mô tả lỗi, link chuyển trang. Kết quả: `npm.cmd run test:web` 12/12 đạt trong PowerShell; build:web vẫn đạt. Kiểm test có bắt lỗi: đổi tạm min(8) thành min(7) thì đúng test "mật khẩu ngắn hơn 8 ký tự" fail, đã khôi phục. Test chỉ kiểm validation phía client; chưa có test gọi API, responsive hay E2E.
23. Giới hạn môi trường: chạy cùng lệnh qua Git Bash thì cả 12 test fail với "Invalid Chai property: toBeInTheDocument" (setup jest-dom không áp dụng), chưa tìm nguyên nhân gốc. Dùng PowerShell/CMD với npm.cmd. Lưu ý: không đọc rồi ghi lại file tiếng Việt bằng Get-Content/WriteAllText mặc định của PowerShell 5.1 vì làm hỏng mã hóa UTF-8; đã từng làm hỏng schemas.ts khi thử và đã khôi phục.
24. Chuẩn bị PostgreSQL cho chặng 4: máy có sẵn PostgreSQL 17.4 cài trên Windows (dịch vụ postgresql-x64-17, cổng 5432, listen_addresses='*') nhưng không ai biết mật khẩu `postgres` (notes-api dùng psql trong container Docker, role `notes`, không phải bản Windows). Theo lựa chọn của người học, tạo container Docker riêng cho TeamBoard, không đụng bản Windows, notes-api hay stack uniplan. File: `compose.dev.yml` (image postgres:17-bookworm, container teamboard-dev-db, volume teamboard-dev_teamboard_dev_pgdata, chỉ bind 127.0.0.1:5433) và `deploy/dev-db/init.sh` (chạy một lần khi volume trống: tạo role teamboard_app không superuser/createdb, database teamboard_dev và teamboard_integration_test, REVOKE CONNECT FROM PUBLIC). Bí mật nằm ở `apps/api/.env` (gitignore, mật khẩu hex ngẫu nhiên, gồm DATABASE_URL và TEST_DATABASE_URL); không ghi vào tài liệu/Git.
25. Kiểm thực tế: container healthy; init.sh chạy đủ CREATE ROLE/2 DATABASE/2 REVOKE; kết nối bằng teamboard_app vào cả hai DB qua 127.0.0.1:5433 (super=false, createdb=false); tạo/xóa bảng thử trong teamboard_dev thành công; tạo database bị từ chối. Chưa có schema/migration/bảng nghiệp vụ. Lệnh dùng lại: `docker compose -f compose.dev.yml --env-file apps/api/.env up -d` (khởi động), `... stop` (dừng giữ dữ liệu), `... down -v` (xóa cả dữ liệu, chỉ khi muốn làm lại từ đầu; init.sh chỉ chạy lại khi volume trống).
26. Bước tiếp theo: khởi tạo apps/api (Express + TypeScript, config fail-fast đọc DATABASE_URL, health route); chờ người học. Trước đó: chặng 3 còn màn hình nghiệp vụ, fetch wrapper/TanStack Query đi cùng chặng 4 khi có backend. Người học tự chạy Git; router/layout/UI states/form/test là các mốc commit phù hợp sau đọc/review.

Kiểm bổ sung bản build: preview chạy 127.0.0.1:4173, browser render đúng App/CSS, favicon SVG trả 200, không có console error/warning; đã dừng preview. Có public/favicon.svg và bỏ .gitkeep ở public. git diff --check đạt; dist/node_modules được bỏ qua đúng.

Đầu ra phần 5: [SEED-MIGRATION-KIEM-CHUNG.md](SEED-MIGRATION-KIEM-CHUNG.md). Đã đồng bộ chỉ dẫn/trạng thái ở AGENTS, README, CHANG-2, LO-TRINH, DU-LIEU và API. Chỉ kiểm tính toàn vẹn tài liệu; chưa có test sản phẩm hoặc số liệu hiệu năng.
