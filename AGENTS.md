# TeamBoard — hướng dẫn làm việc

## Đọc trước khi làm

- Đọc `README.md`, `docs/TIEN-DO.md`, `docs/LO-TRINH.md` và `docs/THIET-KE.md` khi bắt đầu phiên mới.
- Khi học chặng 1, đọc thêm `docs/CHANG-1.md`. Kiểm tra code và file thực tế trước khi kết luận tiến độ.
- Chặng 2 đã soạn đủ thiết kế phần 1–5: đọc `docs/CHANG-2.md` và `docs/DU-LIEU.md`. ERD logic chưa phải schema SQL hoàn chỉnh hoặc database đã triển khai.
- Khi làm luồng ghi/auth, đọc `docs/TRANSACTION.md`: MVP khóa workspace trước mọi mutation trong nhóm, kiểm lại quyền sau khóa; session có CSRF token độc lập. Phần 3 đã soạn nhưng chưa triển khai/test thật.
- Phần 4 đã có `docs/API.md`: nguồn hợp đồng method/path, request/response/error/query chính của MVP. Đối chiếu cùng đặc tả dữ liệu và transaction trước triển khai; không coi bảng route là API đã tồn tại.
- Phần 5 ở `docs/SEED-MIGRATION-KIEM-CHUNG.md`: đích DB riêng, fixture demo, quy trình migration và ma trận kiểm chứng. Chưa có script thực thi; giữ chặng 2 [~] tới khi có bằng chứng thực hành. Có thể sang chặng 3 khởi tạo theo luồng và hoàn thành các kiểm tra còn thiếu khi triển khai.
- Đây là dự án bài 15, tiếp nối dự án học backend ở `../notes-api/`. Các bài 0–14 và lộ trình cũ nằm ở đó; chỉ đọc phần cần tham khảo.
- Chặng 3 có frontend/router/layout và components/feedback LoadingState/EmptyState/ErrorState: đọc `docs/CHANG-3.md` mục 8–12. Có /dev/ui-states và menu Phát triển chỉ khi import.meta.env.DEV; retry timer chỉ là mô phỏng, không gọi API hoặc thay dữ liệu workspace thật. Router có hai layout qua Outlet; đã có auth guard (RequireAuth/GuestOnly), form login/register gọi API thật và fetch wrapper + TanStack Query (xem TIEN-DO mục 50–54); packages/contracts đã có source (kiểu và schema Zod dùng chung: auth, workspace, mã lỗi, phân trang): web và api nạp thẳng mã nguồn qua alias/paths khi dev, test, typecheck; bản dist chỉ dùng cho build:api và start. Bản triển khai Docker Compose + Caddy ở deploy/prod (xem README ở đó). Node v24.14.0, npm 11.9.0; dùng npm.cmd trong PowerShell nếu npm.ps1 bị chặn. Người học yêu cầu từng phần nhỏ; bước tiếp theo chờ người học chọn (gợi ý: Playwright E2E rồi luồng workspace).

## Cách cộng tác và giảng bài

- Trả lời bằng tiếng Việt, giải thích trực tiếp, không cần liên hệ PHP/Zend.
- Mục tiêu: hiểu yêu cầu, thiết kế, code, gỡ lỗi và kiểm chứng toàn luồng; không cần học thuộc lệnh.
- Đi từng phần nhỏ của từng chặng. Trình bày vấn đề, ví dụ và lý do lựa chọn trước khi triển khai phần tương ứng.
- Phân biệt rõ: đề xuất, đã thống nhất, đã triển khai, đã kiểm chứng. Không coi một đề xuất của AI là quyết định đã được người học chấp nhận.
- Chặng 1 hiện tập trung yêu cầu và thiết kế; chưa được yêu cầu dựng toàn bộ sản phẩm.
- Người học đã giao AI hoàn thiện toàn bộ chặng 1 và giải thích trong chat để tập trung thực hành fullstack. Thiết kế cơ sở đã có trong THIET-KE.md; không yêu cầu xác nhận lại từng lựa chọn thông thường hoặc bắt làm lại chặng 1. Quyền này không tự mở rộng sang xây toàn bộ ứng dụng.
- Cuối mỗi phần/buổi có thay đổi thực tế, cập nhật tiến độ và quyết định liên quan, ghi rõ việc tiếp theo.
- Người học sẽ đọc lướt tài liệu và hỏi kỹ chỗ chưa hiểu. Tiếp tục viết tài liệu chi tiết, tóm tắt ngắn trong chat; báo mốc commit/push khi xong một nhóm thay đổi có ý nghĩa, không bắt dừng sau từng file. Người học vẫn tự chạy Git.
- Từ 2026-12-01, sau mỗi phần có thay đổi giao diện, chạy/kiểm rồi mở đúng URL bằng trình duyệt hiển thị cho người học xem ngay, giữ server cần thiết để họ thao tác. Tái sử dụng server đúng dự án nếu đang chạy. Được dừng các server TeamBoard dư thừa sau khi xác minh tiến trình/đường dẫn và không còn cần; ưu tiên dừng qua session đã mở, không kill hàng loạt theo cổng hoặc dừng dịch vụ dự án khác.

## Phạm vi dự án

- TeamBoard nằm riêng cạnh notes-api. Giữ nguyên bài học, code và dữ liệu notes-api khi làm TeamBoard, trừ khi người dùng yêu cầu sửa chúng.
- Thiết kế cơ sở: React/TypeScript/Tailwind, một backend Node/Express chia module, PostgreSQL/Drizzle, cookie session database với Origin/CSRF, Caddy cùng origin /api.
- Bộ công cụ người học đã chốt tại THIET-KE.md mục 8.5: Vite, React Router Declarative, TanStack Query + fetch wrapper, React Hook Form + Zod/resolvers, Vitest, React Testing Library/user-event/jsdom và Playwright; backend dev/build bằng tsx/tsc. Chỉ phiên bản còn cần kiểm tra tương thích khi khởi tạo; không hỏi lại lựa chọn đã chốt nếu không có lý do mới.
- Người học bổ sung shadcn/ui ngày 2026-11-30. Đã cấu hình new-york/neutral, Tailwind 4.3.5 qua @tailwindcss/vite, CLI shadcn 4.23.1 ở devDependencies của web. Component ở src/components/ui, components.json nằm apps/web; dùng CLI từ workspace web, không tạo packages/ui khi chỉ một frontend dùng.
- Người học muốn tự chạy lệnh Git và được giải thích. Hướng dẫn commit/push để người học thực hiện; không tự commit/push nếu chưa được yêu cầu.
- Việc tái sử dụng code cần được đánh giá theo thiết kế mới, không sao chép toàn bộ Notes API mặc định.
- Dùng dữ liệu giả khi học. Không ghi bí mật, token, mật khẩu hoặc dữ liệu cá nhân vào tài liệu/Git.

## Kiểm chứng

- Frontend: npm.cmd ci để cài từ lockfile, npm.cmd run dev:web để chạy; npm.cmd run typecheck:web để kiểm kiểu, npm.cmd run build:web để kiểm kiểu và build. npm.cmd run preview:web xem dist đã build, không dùng làm server production.
- Đã kiểm build/typecheck và smoke browser cho router/layout/trạng thái UI, gồm Playwright script tạm ngoài repo. Có form login/register (React Hook Form + Zod) gọi API thật, test frontend 314 test Vitest/RTL (kèm test chạy App thật với server giả) và test backend 696 test (cần PostgreSQL thật); `npm.cmd run test:web` từ PowerShell (qua Git Bash test fail do lỗi môi trường chưa rõ). Playwright E2E: 86 test (auth, workspace, thành viên, lời mời, project, task, bình luận, bảng Kanban, thông báo, tài khoản, tệp đính kèm, nhật ký, tổng quan, CSRF, mất mạng) chạy bằng npm.cmd run test:e2e với database riêng teamboard_e2e_test và cổng riêng (api 3101, web 5174), không đụng server dev. Đã có workspace (tạo/đổi tên/lưu trữ), thành viên, chuyển owner, rời nhóm, lời mời (mục 6, TIEN-DO mục 61) và project với khóa lạc quan version (mục 7, TIEN-DO mục 62); task (mục 8, TIEN-DO mục 63) gồm cả trả nợ bỏ assignee khi gỡ thành viên, rời nhóm hoặc hạ viewer. Không coi smoke/demo là đã kiểm nghiệp vụ.
- Backend `apps/api` đã có khung Express 5 + TypeScript và health route (chưa auth/migration/nghiệp vụ); `npm.cmd run test:api` cần database teamboard_integration_test đang chạy (compose.dev.yml, cổng 5433, bí mật ở apps/api/.env gitignore).
- jsdom bị giới hạn 29.1.1 vì Node 24.14.0 (jsdom 30+ cần ≥24.15). Không ghi lại file tiếng Việt bằng Get-Content/WriteAllText mặc định của PowerShell 5.1 (hỏng UTF-8); dùng Edit/Write.
- Mỗi tính năng cần kiểm tra hành vi phù hợp, gồm các nhánh lỗi và quyền truy cập.
