# TeamBoard — hướng dẫn làm việc

## Đọc trước khi làm

- Đọc `README.md`, `docs/TIEN-DO.md`, `docs/LO-TRINH.md` và `docs/THIET-KE.md` khi bắt đầu phiên mới.
- Khi học chặng 1, đọc thêm `docs/CHANG-1.md`. Kiểm tra code và file thực tế trước khi kết luận tiến độ.
- Chặng 2 đã soạn đủ thiết kế phần 1–5: đọc `docs/CHANG-2.md` và `docs/DU-LIEU.md`. ERD logic chưa phải schema SQL hoàn chỉnh hoặc database đã triển khai.
- Khi làm luồng ghi/auth, đọc `docs/TRANSACTION.md`: MVP khóa workspace trước mọi mutation trong nhóm, kiểm lại quyền sau khóa; session có CSRF token độc lập. Phần 3 đã soạn nhưng chưa triển khai/test thật.
- Phần 4 đã có `docs/API.md`: nguồn hợp đồng method/path, request/response/error/query chính của MVP. Đối chiếu cùng đặc tả dữ liệu và transaction trước triển khai; không coi bảng route là API đã tồn tại.
- Phần 5 ở `docs/SEED-MIGRATION-KIEM-CHUNG.md`: đích DB riêng, fixture demo, quy trình migration và ma trận kiểm chứng. Chưa có script thực thi; giữ chặng 2 [~] tới khi có bằng chứng thực hành. Có thể sang chặng 3 khởi tạo theo luồng và hoàn thành các kiểm tra còn thiếu khi triển khai.
- Đây là dự án bài 15, tiếp nối dự án học backend ở `../notes-api/`. Các bài 0–14 và lộ trình cũ nằm ở đó; chỉ đọc phần cần tham khảo.

## Cách cộng tác và giảng bài

- Trả lời bằng tiếng Việt, giải thích trực tiếp, không cần liên hệ PHP/Zend.
- Mục tiêu: hiểu yêu cầu, thiết kế, code, gỡ lỗi và kiểm chứng toàn luồng; không cần học thuộc lệnh.
- Đi từng phần nhỏ của từng chặng. Trình bày vấn đề, ví dụ và lý do lựa chọn trước khi triển khai phần tương ứng.
- Phân biệt rõ: đề xuất, đã thống nhất, đã triển khai, đã kiểm chứng. Không coi một đề xuất của AI là quyết định đã được người học chấp nhận.
- Chặng 1 hiện tập trung yêu cầu và thiết kế; chưa được yêu cầu dựng toàn bộ sản phẩm.
- Người học đã giao AI hoàn thiện toàn bộ chặng 1 và giải thích trong chat để tập trung thực hành fullstack. Thiết kế cơ sở đã có trong THIET-KE.md; không yêu cầu xác nhận lại từng lựa chọn thông thường hoặc bắt làm lại chặng 1. Quyền này không tự mở rộng sang xây toàn bộ ứng dụng.
- Cuối mỗi phần/buổi có thay đổi thực tế, cập nhật tiến độ và quyết định liên quan, ghi rõ việc tiếp theo.
- Người học sẽ đọc lướt tài liệu và hỏi kỹ chỗ chưa hiểu. Tiếp tục viết tài liệu chi tiết, tóm tắt ngắn trong chat; báo mốc commit/push khi xong một nhóm thay đổi có ý nghĩa, không bắt dừng sau từng file. Người học vẫn tự chạy Git.

## Phạm vi dự án

- TeamBoard nằm riêng cạnh notes-api. Giữ nguyên bài học, code và dữ liệu notes-api khi làm TeamBoard, trừ khi người dùng yêu cầu sửa chúng.
- Thiết kế cơ sở: React/TypeScript/Tailwind, một backend Node/Express chia module, PostgreSQL/Drizzle, cookie session database với Origin/CSRF, Caddy cùng origin /api.
- Bộ công cụ người học đã chốt tại THIET-KE.md mục 8.5: Vite, React Router Declarative, TanStack Query + fetch wrapper, React Hook Form + Zod/resolvers, Vitest, React Testing Library/user-event/jsdom và Playwright; backend dev/build bằng tsx/tsc. Chỉ phiên bản còn cần kiểm tra tương thích khi khởi tạo; không hỏi lại lựa chọn đã chốt nếu không có lý do mới.
- Người học muốn tự chạy lệnh Git và được giải thích. Hướng dẫn commit/push để người học thực hiện; không tự commit/push nếu chưa được yêu cầu.
- Việc tái sử dụng code cần được đánh giá theo thiết kế mới, không sao chép toàn bộ Notes API mặc định.
- Dùng dữ liệu giả khi học. Không ghi bí mật, token, mật khẩu hoặc dữ liệu cá nhân vào tài liệu/Git.

## Kiểm chứng

- Hiện chưa có mã ứng dụng, package.json hoặc lệnh build/test. Không báo đã chạy test.
- Khi có code, bổ sung lệnh cài/chạy/kiểm tra vào README và hướng dẫn này.
- Mỗi tính năng cần kiểm tra hành vi phù hợp, gồm các nhánh lỗi và quyền truy cập.
