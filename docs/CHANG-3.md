# Chặng 3 — cấu trúc dự án và frontend

## 1. Trạng thái và phạm vi bước đầu

Ngày 2026-11-30: đã tạo cấu trúc thư mục, npm workspaces, frontend React/Vite/TypeScript tối thiểu và tích hợp Tailwind/shadcn/ui với Button mẫu ở bước 9. Backend, contracts và PostgreSQL chưa triển khai. Chặng 3 mới bắt đầu; phần thực hành chặng 2 vẫn còn. Các bước bên dưới ghi rõ trạng thái tại từng mốc.

Mục tiêu trước mắt là biết code sẽ đặt ở đâu. Các thư mục hiện là chỗ dành sẵn; khi có code đầu tiên trong một thư mục, xóa file .gitkeep tại đó. .gitkeep là file rỗng theo quy ước để Git lưu thư mục, không có chức năng chạy ứng dụng.

## 2. Cây thư mục đã tạo

```text
teamboard/
├── apps/
│   ├── web/
│   │   ├── public/
│   │   └── src/
│   │       ├── app/
│   │       ├── components/ui/
│   │       ├── features/
│   │       │   ├── auth/
│   │       │   ├── workspaces/
│   │       │   ├── memberships/
│   │       │   ├── projects/
│   │       │   └── tasks/
│   │       ├── lib/
│   │       └── styles/
│   └── api/
│       ├── src/
│       │   ├── config/
│       │   ├── db/schema/
│       │   ├── middleware/
│       │   ├── modules/
│       │   │   ├── auth/
│       │   │   ├── workspaces/
│       │   │   ├── memberships/
│       │   │   ├── projects/
│       │   │   └── tasks/
│       │   └── lib/
│       ├── drizzle/
│       └── tests/
│           ├── integration/
│           └── migration/
├── packages/
│   └── contracts/src/
├── tests/e2e/
├── deploy/
└── docs/
```

Cây trên tập trung thư mục; các package.json và lockfile mới được giải thích ở mục 7. Cấu trúc này nối tiếp [THIET-KE.md mục 8.2](THIET-KE.md#82-module-và-cấu-trúc-dự-kiến).

## 3. Frontend: apps/web

| Thư mục | Trách nhiệm | Ví dụ file sẽ viết khi cần |
|---|---|---|
| src/app | Ghép ứng dụng: router, provider và layout chung | router.tsx, providers.tsx |
| src/components/ui | Component giao diện dùng ở nhiều tính năng | Button.tsx, Input.tsx |
| src/features/auth | Màn hình/form và logic giao diện đăng nhập | LoginPage.tsx |
| src/features/workspaces | Chọn, tạo, xem workspace | WorkspaceListPage.tsx |
| src/features/memberships | Thành viên, role và lời mời | MembersPage.tsx |
| src/features/projects | Danh sách và giao diện project | ProjectListPage.tsx |
| src/features/tasks | Danh sách, lọc và form task | TaskListPage.tsx |
| src/lib | Hạ tầng dùng chung trong frontend | HTTP fetch wrapper |
| src/styles | CSS chung và điểm tích hợp Tailwind | global.css |
| public | Tài nguyên tĩnh phục vụ theo tên cố định | favicon, robots.txt khi cần |

Code riêng của task đặt gần task; chỉ chuyển sang components/ui hoặc lib khi thực sự dùng chung. Không tạo sẵn mọi hook/component chỉ để lấp thư mục. Component test sẽ đặt cạnh code được kiểm tra; chưa cần một thư mục test cho từng feature.

## 4. Backend: apps/api

| Thư mục | Trách nhiệm | Ví dụ sẽ viết |
|---|---|---|
| src/config | Đọc và kiểm cấu hình môi trường của server | env.ts |
| src/db | Khởi tạo pool, kết nối Drizzle và công cụ transaction | pool.ts |
| src/db/schema | Khai báo bảng/cột/constraint bằng TypeScript | users.ts, tasks.ts |
| src/middleware | Bước xử lý HTTP dùng chung: phiên, Origin/CSRF, rate limit, lỗi | error-handler.ts |
| src/modules | Nghiệp vụ chia theo auth/workspaces/memberships/projects/tasks | Các lớp của module bên dưới |
| src/lib | Tiện ích chung chỉ dùng phía server | lỗi nghiệp vụ, tiện ích mật mã khi cần |
| drizzle | Migration SQL và metadata do công cụ sinh, được review và đưa vào Git | SQL sau khi có schema |
| tests/integration | Test SQL/API/transaction trên PostgreSQL test riêng | kiểm scope, rollback, cạnh tranh |
| tests/migration | Test nâng cấp schema khi có dữ liệu cũ và migration lỗi | fixture migration/test |

**Pool** là nhóm kết nối PostgreSQL để tái sử dụng; nó là một đối tượng được code khởi tạo, không phải một tầng nghiệp vụ hay một thư mục riêng bắt buộc.

Trong mỗi module, khi triển khai sẽ tạo các file theo trách nhiệm:

```text
modules/tasks/
  tasks.routes.ts       Khai báo URL và gắn middleware/controller
  tasks.controller.ts   Nhận request và trả HTTP response
  tasks.service.ts      Quyền, nghiệp vụ và điều phối transaction
  tasks.repository.ts   Truy vấn database với scope và transaction được truyền vào
```

Đây là ví dụ file tương lai, hiện chỉ có thư mục. Repository không tự COMMIT giữa luồng nghiệp vụ. Middleware có thể kiểm dữ liệu đầu vào nhưng service vẫn kiểm quyền/quy tắc hiện tại trong transaction theo [TRANSACTION.md](TRANSACTION.md). Schema request dùng chung sẽ ở contracts; schema bảng DB ở src/db/schema, hai loại này có mục đích khác nhau.

Module memberships quản lý cả thành viên lẫn lời mời, đúng thiết kế đã có. Chưa tạo thêm module cache, realtime, file hoặc thông báo.

## 5. Phần dùng chung, test và triển khai

- **packages/contracts/src:** schema Zod và kiểu request/response công khai cho cả web và api. Không chứa password hash, DB client, secrets hoặc import từ apps/api. Backend vẫn phải validate request, kể cả frontend đã validate.
- **tests/e2e:** Playwright kiểm toàn luồng trên trình duyệt thật. Khác với apps/api/tests chỉ tập trung backend/database.
- **deploy:** dành cho Docker/Compose/Caddy khi đến triển khai. Hiện chưa có cấu hình hay dịch vụ chạy.
- **docs:** bài học, thiết kế và tiến độ đang có; tiếp tục lưu cùng source trong Git.

Hướng phụ thuộc dự kiến: web → contracts và api → contracts; contracts không phụ thuộc vào hai app. Web gọi API qua HTTP, không import repository hoặc service backend.

Đã có một package.json tại gốc và package.json cho web/api/contracts, cùng một package-lock.json tại gốc theo npm workspaces. Các package chưa có source/export để import; web/api chưa khai báo dependency contracts, sẽ nối khi có schema dùng chung đầu tiên.

## 6. Bước tiếp theo

1. Đã kiểm Node/npm và cấu hình npm workspaces, xem mục 7.
2. Tiếp theo chọn dependency tương thích, cấu hình TypeScript và lệnh dev/build/typecheck theo từng phần nhỏ.
3. Khởi tạo React/Vite/Tailwind và Express tối thiểu, kiểm thực sự chạy được rồi ghi kết quả vào tiến độ.
4. Dựng layout/router và từng trạng thái loading/empty/error; nối API/database theo các luồng tiếp theo. Không đánh dấu auth hoặc dữ liệu đã hoạt động chỉ vì có giao diện.

Đã bổ sung lệnh frontend ở mục 8; chưa có test hoặc lệnh backend. Không thêm script giả hoặc dùng --if-present để tạo kết quả xanh khi chưa có kiểm tra thật.

## 7. Bước nhỏ thứ hai: npm workspaces

### 7.1. Những file đã tạo

| File | Vai trò |
|---|---|
| package.json tại gốc | Khai báo tên dự án và danh sách ba workspace |
| apps/web/package.json | Khai báo package @teamboard/web cho frontend |
| apps/api/package.json | Khai báo package @teamboard/api cho backend |
| packages/contracts/package.json | Khai báo package @teamboard/contracts cho dữ liệu công khai dùng chung |
| package-lock.json tại gốc | Ghi trạng thái các package và liên kết workspace; sau khi cài thư viện sẽ khóa cả dependency |

Hiểu đơn giản: một repository có ba package, npm ở gốc biết cả ba. Sau này cài thư viện đúng package bằng -w, không cần quản lý ba lockfile riêng. Cách khai báo dựa trên [tài liệu npm workspaces](https://docs.npmjs.com/cli/v11/using-npm/workspaces/).

Các field đang dùng:

- name: tên npm nhận diện package; @teamboard là phạm vi tên dùng trong dự án, không đòi tạo tài khoản/tổ chức npm để dùng local.
- version: 0.0.0 cho giai đoạn khởi tạo; chưa phải phiên bản phát hành sản phẩm.
- private: true: ngăn vô tình publish package lên npm; không quyết định repository GitHub public/private.
- workspaces: ba đường dẫn package con do package gốc quản lý.
- type: module ở package con: chọn cách hiểu file JavaScript theo ES modules, chuẩn bị dùng import/export. Field này chưa cấu hình TypeScript và chưa tạo build.

### 7.2. Đã kiểm tra những gì?

- Môi trường quan sát được: Node v24.14.0, npm 11.9.0. Chưa chọn phiên bản dependency hoặc kết luận chúng tương thích trước khi cài.
- Sinh lockfile bằng npm.cmd install --package-lock-only --ignore-scripts --offline --no-audit --no-fund. Không tải thư viện hoặc chạy lifecycle script; chưa tạo node_modules/liên kết vật lý cho workspace.
- Kiểm npm đọc được đúng ba workspace bằng lệnh bên dưới. Đây là kiểm cấu hình, chưa phải test ứng dụng.

Từ thư mục teamboard, có thể xem lại bằng:

```bash
node --version
npm.cmd --version
npm.cmd pkg get name --workspaces
```

Trong CMD cũng có thể dùng npm thay npm.cmd. Trong PowerShell của phiên này, npm.ps1 bị Execution Policy chặn; gọi npm.cmd trực tiếp hoạt động, không cần đổi Execution Policy.

Các file package.json và package-lock.json đưa lên Git cùng source. node_modules vẫn được bỏ qua theo .gitignore. Dừng ở cấu hình workspace trong bước này; bước tiếp theo khởi tạo frontend React/Vite/TypeScript trước, sau đó mới tới backend và contracts theo nhu cầu.

## 8. Khởi tạo frontend React + Vite + TypeScript

### 8.1. Khởi tạo có viết component không?

Có một component gốc App rất nhỏ, chỉ hiển thị tiêu đề TeamBoard và một dòng mô tả. Mục đích là chứng minh React đã render được. Chưa xây component nghiệp vụ, login, layout quản lý, project/task hoặc kết nối API.

Do apps/web đã có package.json và các thư mục theo dự án, bổ sung file trực tiếp theo cơ chế [Vite](https://vite.dev/guide/) và tham khảo [template React TypeScript chính thức](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts); không chạy generator ghi đè khung hiện có. Chỉ thêm các công cụ cần cho bước này; Tailwind, router, Query và form sẽ được tích hợp từng phần sau.

### 8.2. Vai trò các file mới

| File trong apps/web | Vai trò |
|---|---|
| index.html | Trang HTML đầu vào, có thẻ root để React gắn giao diện |
| src/main.tsx | Lấy root, khởi tạo React và render App bên trong StrictMode; import CSS chung |
| src/app/App.tsx | Component gốc, hiện chỉ hiển thị nội dung tối thiểu |
| src/styles/global.css | CSS cơ bản để trang đọc được; chưa tích hợp Tailwind |
| public/favicon.svg | Biểu tượng tab tối thiểu, được khai báo trong index.html |
| vite.config.ts | Gắn plugin React, đặt cổng dev/preview và chỉ bind loopback |
| tsconfig.json | Liệt kê hai cấu hình TypeScript con cho IDE/công cụ |
| tsconfig.app.json | Kiểm TypeScript của code chạy trên trình duyệt, có kiểu DOM/JSX |
| tsconfig.node.json | Kiểm TypeScript của vite.config.ts chạy phía Node, có kiểu Node |

Luồng khởi động:

```text
Vite phục vụ index.html
  → trình duyệt tải src/main.tsx
  → createRoot gắn vào <div id="root">
  → render <App />
```

React/react-dom là dependency chạy ứng dụng. Vite, plugin React, TypeScript và các package @types là devDependency phục vụ phát triển/build/kiểm kiểu. Các bản được cài chính xác ghi trong apps/web/package.json và khóa dependency đầy đủ bằng package-lock.json gốc.

Không cần học thuộc mọi tùy chọn TypeScript: strict giúp kiểm kiểu chặt; noEmit nghĩa là kiểm mà không xuất JS; Vite chịu trách nhiệm tạo bundle. Hai cấu hình tách môi trường browser với Node để tránh coi API của Node là có sẵn trong trình duyệt.

### 8.3. Chạy từ thư mục teamboard

```bash
npm.cmd ci
npm.cmd run dev:web
```

Khi node_modules đã được cài ở máy hiện tại thì không cần chạy lại ci cho mỗi lần mở dev server. npm ci dùng lockfile để cài lại dependency; đây không phải lệnh khởi động ứng dụng.

Mở http://127.0.0.1:5173. Dừng server bằng Ctrl+C. Cấu hình strictPort báo lỗi nếu cổng đã dùng, không tự chuyển sang cổng khác. Chưa có proxy /api vì backend chưa chạy.

Các lệnh kiểm tra/build riêng:

```bash
npm.cmd run typecheck:web
npm.cmd run build:web
npm.cmd run preview:web
```

typecheck:web kiểm cả code browser và vite.config.ts bằng tsc --noEmit. build:web chạy typecheck rồi tạo apps/web/dist. preview:web phục vụ bản dist đã build tại http://127.0.0.1:4173 để xem thử; không phải server production. Chạy preview thay dev nếu muốn kiểm bản build, không cần chạy cả hai để học bước này.

Script ở package gốc chuyển lệnh xuống @teamboard/web; có thể viết tương đương npm.cmd run dev --workspace=@teamboard/web. Các package api/contracts vẫn chưa có script hoặc source thực thi. Chưa có unit/component/E2E test.

### 8.4. Bước tiếp theo

Kết quả kiểm ngày 2026-11-30: npm.cmd run build:web thành công, gồm kiểm kiểu browser/config rồi build bằng Vite 8.4.0. Dev server chạy được; trình duyệt render đúng h1 TeamBoard, mô tả tiếng Việt và CSS, không có Vite error overlay. Đây là smoke trang khởi động, chưa có test nghiệp vụ. Server dùng để kiểm đã được dừng; người học chạy lại dev:web khi muốn xem trang.

Đã kiểm thêm bản build qua preview ở 127.0.0.1:4173: React render đúng, favicon trả 200 và không có console error/warning. Preview cũng đã dừng sau kiểm tra. Build và node_modules được gitignore đúng.

Sau bước khởi tạo, người học yêu cầu tích hợp Tailwind cùng shadcn/ui; đã thực hiện ở mục 9. Router/layout rồi tới từng tính năng sẽ làm sau.

## 9. Tailwind và shadcn/ui

### 9.1. Vai trò của hai công cụ

Người học bổ sung shadcn/ui vào stack ngày 2026-11-30 và yêu cầu cài cùng Tailwind. Đã cập nhật THIET-KE.md mục 8.5.

| Công cụ | Giải quyết việc gì? | Ví dụ |
|---|---|---|
| Tailwind CSS | Viết giao diện bằng các utility class | px-4, py-8, text-3xl, sm:px-6 |
| shadcn/ui | Cung cấp mã component có sẵn để đưa vào dự án và tùy chỉnh | Button với variant, size, disabled và focus styles |
| Radix UI | Primitive hỗ trợ hành vi/composition cho các component tương ứng | Slot cho Button có asChild; dialog/menu sẽ thêm khi cần |

Với shadcn, component nằm ngay trong source của mình. Muốn đổi Button dùng chung thì sửa src/components/ui/button.tsx; muốn đổi màu chung thì sửa CSS variables trong global.css; muốn đổi logic task thì sửa feature tasks. Không cần vào node_modules để tùy chỉnh giao diện.

Đây là bước cấu hình UI và kiểm một component mẫu. Chưa có trang đăng nhập, danh sách project/task hoặc request backend. Button “Kiểm tra giao diện” chỉ đổi React state local để xác minh tương tác.

### 9.2. Cấu hình đã chọn

- Tailwind 4.3.5 và @tailwindcss/vite 4.3.5, tương thích Vite 8 theo peerDependencies đã kiểm. Plugin đặt trong vite.config.ts, CSS bắt đầu bằng @import "tailwindcss". Bước này không cần tailwind.config.js hoặc PostCSS config theo cách cài Vite của v4.
- CLI shadcn 4.23.1 cài ở devDependencies của web; dùng bản local thay chạy latest tùy thời điểm. Component được sinh vào source, không tự cập nhật theo CLI nếu không chạy lệnh cập nhật/thêm lại.
- Kiểu new-york, nền primitive Radix, bảng màu neutral và CSS variables; chọn sẵn để khởi đầu, có thể tùy chỉnh theo UI sau. components.json khai báo rsc=false vì đây là React SPA, tsx=true vì dùng TypeScript.
- UI component giữ trong apps/web/src/components/ui. Monorepo hiện chỉ có một frontend dùng chúng nên chưa cần tạo packages/ui. packages/contracts vẫn chỉ dành cho dữ liệu công khai dùng chung FE/BE.
- Đã có màu light/dark trong CSS; chưa xây nút đổi theme, lưu lựa chọn hoặc chọn theme hệ điều hành.

Nguồn đối chiếu: [Tailwind với Vite](https://tailwindcss.com/docs/installation/using-vite), [shadcn cho Vite hiện có](https://ui.shadcn.com/docs/installation/vite), [cấu hình thủ công shadcn](https://ui.shadcn.com/docs/installation/manual).

### 9.3. Những file cần biết

| File | Ý nghĩa |
|---|---|
| apps/web/components.json | CLI biết kiểu UI, file CSS, alias và nơi đặt component |
| apps/web/vite.config.ts | Thêm plugin Tailwind và alias @ trỏ tới src |
| apps/web/tsconfig.json và tsconfig.app.json | Khai báo paths để TypeScript/IDE hiểu @/* → ./src/* |
| apps/web/src/styles/global.css | Import Tailwind/animation/shadcn CSS, theme tokens và base styles |
| apps/web/src/lib/utils.ts | Export cn từ package cn để component gộp class qua điểm dùng chung |
| apps/web/src/components/ui/button.tsx | Source Button do CLI sinh; đã chỉnh import cn qua utils local |
| apps/web/src/app/App.tsx | Dùng Button và Tailwind để kiểm UI, phản hồi qua state local |

Alias giúp import Button bằng @/components/ui/button thay chuỗi đường dẫn tương đối dài. Cần cả Vite lẫn TypeScript hiểu alias: Vite lo chạy/build, TypeScript lo kiểm kiểu/IDE. paths dùng đường dẫn tương đối ./src/*, không cần baseUrl ở TypeScript 7.

Theme dùng tên theo vai trò như primary, background, muted-foreground thay mã màu rải trong component. @theme inline nối các CSS variables với utility Tailwind như bg-primary. cn hỗ trợ ghép class có điều kiện và xử lý xung đột utility; class-variance-authority khai báo nhóm variant/size của Button. Không cần học hết nội dung CSS hoặc Button trước khi dùng.

### 9.4. Thêm component khi cần

Button đã được thêm bằng CLI chính thức, chạy từ gốc teamboard:

```bash
npm.cmd exec --workspace=@teamboard/web -- shadcn add button --yes
```

Không cần chạy lại lệnh này. Sau này thêm component khác, ví dụ input, bằng:

```bash
npm.cmd exec --workspace=@teamboard/web -- shadcn add input
```

Lệnh chạy trong workspace web để đọc đúng components.json và sửa đúng package.json. Nó có thể tải source/dependency; review code và lockfile trước commit. Không tự thêm toàn bộ component, không overwrite component đã sửa mà chưa đọc diff. Lệnh mẫu input chưa được chạy trong bước này.

Các dependency runtime liên quan hiện có: cn, class-variance-authority, radix-ui, lucide-react và tw-animate-css. Không giữ đồng thời helper clsx/tailwind-merge tự viết khi component do CLI mới đã dùng cn; utils chỉ re-export helper này. Thư viện có thể vẫn tồn tại transitively trong node_modules.

### 9.5. Kiểm chứng và bước tiếp

- npm.cmd run build:web đạt, gồm TypeScript cho browser/config và Vite build CSS/JS.
- npm ls của workspace web không báo dependency lỗi.
- Preview trên browser render Button với theme đúng: cao 36px, border radius 8px, main padding 32px từ utility Tailwind.
- Tab đưa focus tới Button, có focus ring; Enter kích hoạt và hiện “Nút bấm hoạt động.” trong role=status. Console không có error/warning. Đây là smoke thủ công trên trang mẫu, chưa phải suite component/E2E tự động.

Vẫn chạy trang bằng npm.cmd run dev:web từ gốc và mở http://127.0.0.1:5173. Server preview dùng kiểm đã được dừng sau khi xong. Dừng ở tích hợp Tailwind/shadcn; bước tiếp là router/layout theo yêu cầu người học.

Cấu trúc thư mục, workspace, frontend khởi tạo và bộ UI đã tạo thành mốc phù hợp để commit/push. Người học tự chạy Git; dist/node_modules không đưa vào commit.
