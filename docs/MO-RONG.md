# Mở rộng nghiệp vụ sau MVP

Tài liệu này ghi các tính năng làm thêm sau khi MVP (auth, nhóm, thành viên, lời mời, dự án, công việc) hoàn tất. Mỗi mục nêu quy tắc nghiệp vụ, API, dữ liệu và những gì đã kiểm chứng. Quy ước chung giữ nguyên `docs/API.md` (Origin, CSRF, envelope, thứ tự lỗi) và `docs/TRANSACTION.md` (khóa nhóm trước mọi thay đổi).

## 1. Bình luận công việc

**Quy tắc.** Bình luận là văn bản thuần 1–2.000 ký tự (cắt khoảng trắng hai đầu, đếm theo code point); giao diện hiển thị như chữ thường, không chạy HTML hay Markdown.
- Xem: mọi thành viên (kể cả viewer). Viết: owner, admin, member.
- Sửa: chỉ tác giả (và vẫn phải còn là owner/admin/member). Owner/admin không sửa hộ người khác.
- Xóa: tác giả, hoặc owner/admin. Xóa mềm (`deleted_at`): danh sách bỏ qua, dữ liệu còn để truy vết.
- Nhóm, dự án hoặc công việc đã lưu trữ thì chỉ đọc: thêm/sửa/xóa trả 409 `WORKSPACE_ARCHIVED` / `PROJECT_ARCHIVED` / `TASK_ARCHIVED`.
- Bình luận không có `version`: chỉ tác giả sửa nên không có xung đột nhiều người; hai lần sửa của chính tác giả thì lần sau thắng.
- Tác giả rời nhóm hoặc bị hạ quyền: bình luận cũ vẫn còn (trỏ tài khoản, không trỏ membership).

**API** (đều dưới `/api/workspaces/:workspaceId/tasks/:taskId/comments`)

| Method | Path | Body | Kết quả |
|---|---|---|---|
| GET | `/` | query `page`, `limit` (mặc định 1 và 20, tối đa 100) | 200 list `TaskComment`, cũ trước |
| POST | `/` | `{body}` | 201 `TaskComment` |
| PATCH | `/:commentId` | `{body}` | 200 `TaskComment` |
| DELETE | `/:commentId` | `{}` | 204 |

Thứ tự lỗi: 404 nhóm/thành viên → 403 vai trò → 404 công việc → 404 bình luận (không thuộc task trong đường dẫn cũng 404) → 403 không phải tác giả → 409 lưu trữ → 400 dữ liệu.

**Dữ liệu.** Bảng `task_comments` (migration 0006): `task_id` (CASCADE), `author_id` (RESTRICT), `body` (CHECK 1–2000, đã trim), `edited_at`, `deleted_at`, `created_at`; chỉ mục riêng cho bình luận còn hiệu lực.

**Đã kiểm chứng.** Backend 22 test (quyền theo vai trò, 404 chéo nhóm, phân trang, giới hạn nội dung, HTML lưu nguyên văn, xóa mềm, lưu trữ ba cấp, hai bài đua: 10 bình luận cùng lúc và bình luận đồng thời với hạ quyền); frontend 14 test; E2E 3 kịch bản. Phá thử cố ý: cho người khác sửa, coi viewer là người viết, ai cũng xóa được (đều bị bắt). Bỏ `commentBodySchema.parse` ở form không đổi hành vi vì resolver đã cắt khoảng trắng.

## 2. Bảng Kanban (kéo thả và thứ tự tùy chỉnh)

**Quy tắc.** Mỗi dự án có một bảng ba cột theo trạng thái (Cần làm, Đang làm, Hoàn thành). Thứ tự các thẻ trong cột do người dùng quyết định và được lưu ở server.
- Kéo thẻ sang cột khác = đổi `status`; kéo trong cột = đổi thứ tự. Cả hai là một thao tác `move`, tăng `version` như mọi lần sửa.
- Ai kéo được: owner, admin, member (như quyền sửa công việc). Viewer chỉ xem. Nhóm, dự án hoặc thẻ đã lưu trữ thì không kéo (409 đúng mã). Thẻ đã lưu trữ không nằm trong cột.
- Thẻ mới tạo nằm cuối cột. Đổi trạng thái bằng form sửa đưa thẻ xuống cuối cột mới; sửa mà không đổi trạng thái giữ nguyên chỗ.
- Có đường dùng bàn phím và cảm ứng thay cho chuột: nút "Lên", "Xuống" và ô chọn cột trên từng thẻ.

**Cách lưu thứ tự.** Cột `tasks.position` (số thực, bước 1024). Chèn giữa hai thẻ = trung bình cộng hai vị trí; đầu cột = nhỏ hơn thẻ đầu 1024; cuối cột = lớn hơn thẻ cuối 1024. Hai thẻ sát nhau dưới 0,001 thì đánh số lại cả cột (1024, 2048, ...) rồi chèn; việc đánh số lại không đổi `version` của các thẻ khác vì thứ tự chỉ là chuyện hiển thị. Hàm tính nằm trong `tasks.position.ts` (hàm thuần, có test riêng). Migration 0007 thêm cột và gán thứ tự ban đầu cho thẻ cũ theo ngày tạo.

**API.** `POST /api/workspaces/:workspaceId/tasks/:taskId/move`, body `{version, status, afterTaskId}`; `afterTaskId` là thẻ đứng ngay trước vị trí mới, `null` là đầu cột. Trả 200 `Task`. Danh sách công việc có thêm `sort=position` (kèm `status=...` cho một cột; trả tối đa 100 thẻ mỗi cột trên bảng).
- Thẻ đứng trước không còn trong cột đích (người khác vừa chuyển nó đi) hoặc chính là thẻ đang kéo: 409 `VERSION_CONFLICT`. Bảng tự tải lại, người dùng thử lại.
- Thứ tự lỗi như sửa công việc: 404 → 403 → 409 lưu trữ → 409 version → dữ liệu.

**Giao diện.** Trang `/workspaces/:workspaceId/projects/:projectId/board`, có liên kết "Xem dạng bảng" ở trang dự án. Kéo thả dùng HTML5 gốc, không thêm thư viện. Khi kéo, thẻ nhảy ngay sang chỗ mới (cập nhật tạm), server từ chối thì trả về chỗ cũ và tải lại; trong lúc một thao tác đang chờ thì khóa kéo tiếp để không gửi hai thao tác với version cũ.

**Đã kiểm chứng.** Backend 33 test tích hợp và 8 test hàm thuần (thứ tự ban đầu, chèn đầu/giữa/cuối, sang cột khác, đánh số lại khi khe hẹp, thẻ lưu trữ không làm điểm neo, quyền, lưu trữ ba cấp, dữ liệu sai, hai bài đua: cùng một thẻ cùng version và nhiều thẻ cùng chèn một khe). Frontend 12 test bảng và 11 test hàm thuần. E2E 5 kịch bản (kéo thả thật bằng chuột, nút, tải lại giữ thứ tự, hai người cùng kéo, viewer, dự án lưu trữ, 360px). Phá thử cố ý: bỏ kiểm điểm neo, cho kéo thẻ lưu trữ, không lưu việc đánh số lại, luôn gửi `afterTaskId=null`, viewer kéo được (đều bị bắt); gửi version cố định bằng 1 ban đầu không bị bắt nên đã thêm test version khác 1. Không bắt được: bỏ bước trả về chỗ cũ khi lỗi, vì tải lại sau đó cho cùng kết quả (chỉ khác ở khoảnh khắc ngắn trước khi tải xong).

## 3. Thông báo trong ứng dụng

**Khi nào có thông báo.**
- `task_assigned`: công việc được giao cho một người MỚI (lúc tạo việc đã giao sẵn, hoặc sửa người được giao sang người khác). Giữ nguyên người đang được giao, đổi trường khác hay bỏ giao thì không báo.
- `comment_added`: có bình luận mới, báo cho người được giao và người tạo công việc.
- Không bao giờ báo cho chính người thực hiện (database còn có CHECK `recipient <> actor`); mỗi người nhận một lần cho mỗi sự kiện; người không còn là thành viên của nhóm bị bỏ qua.
- Thông báo được tạo ngay trong transaction của thao tác gây ra nó: thao tác thất bại (quyền, version, lưu trữ, giao cho viewer) thì không để lại thông báo ma.
- Người nhận chỉ thấy thông báo của nhóm mà họ còn là thành viên: bị gỡ hoặc rời nhóm thì thông báo của nhóm đó biến khỏi danh sách và số đếm, tiêu đề công việc không còn lộ.

**API** (không gắn workspace, luôn lọc theo người đang đăng nhập)

| Method | Path | Kết quả |
|---|---|---|
| GET | `/api/notifications?page&limit&status=all|unread` | 200 list `AppNotification`, mới nhất trước |
| GET | `/api/notifications/unread-count` | 200 `{data:{count}}` |
| POST | `/api/notifications/:id/read` | 204; gọi lại vẫn 204 và giữ mốc đọc đầu; của người khác hoặc không tồn tại: 404 |
| POST | `/api/notifications/read-all` | 204, chỉ thông báo của mình |

**Dữ liệu.** Bảng `notifications` (migration 0008): người nhận, người gây ra, nhóm, công việc (CASCADE), loại, `read_at`; chỉ mục cho danh sách và cho đếm chưa đọc.

**Giao diện.** Chuông ở thanh đầu trang (số chưa đọc, 99+ khi từ 100), trang `/notifications` có lọc Tất cả/Chưa đọc, phân trang, "Đánh dấu tất cả đã đọc"; bấm vào một thông báo là mở công việc và đánh dấu đã đọc. Chưa có kênh đẩy thời gian thực: số ở chuông được hỏi lại mỗi 30 giây và khi quay lại tab. Cache khóa `notifications` bị xóa khi đăng xuất.

**Đã kiểm chứng.** Backend 22 test (đủ các nhánh báo/không báo, thao tác thất bại, người rời nhóm, đua 10 bình luận, phân trang, quyền riêng tư sau khi bị gỡ, 401, thiếu CSRF, dữ liệu sai); frontend 12 test; E2E 3 kịch bản. Phá thử cố ý: báo cho chính mình, bỏ kiểm thành viên khi gửi, bỏ lọc theo thành viên khi đọc, báo lại khi giao lại đúng người cũ, luôn gọi đánh dấu đọc, bỏ 99+ (đều bị bắt).

## 4. Tài khoản: đổi mật khẩu và đăng xuất mọi thiết bị

**Vì sao.** Đã có đăng ký, đăng nhập, đăng xuất nhưng chưa có cách đổi mật khẩu. Đổi mật khẩu mà phiên cũ vẫn sống thì kẻ đang giữ phiên bị lộ vẫn vào được, nên hai việc đi cùng nhau.

**Quy tắc**
- Phải nhập đúng mật khẩu hiện tại. Sai: `400 CURRENT_PASSWORD_INVALID` (không dùng 401 để giao diện không nhầm là hết phiên).
- Mật khẩu mới theo luật đăng ký (8–128 ký tự, không cắt khoảng trắng) và phải khác mật khẩu hiện tại.
- Đổi xong: phiên của thiết bị đang dùng giữ nguyên, **mọi phiên khác bị xóa**.
- `POST /api/auth/logout-all`: xóa mọi phiên của tài khoản, kể cả phiên hiện tại, rồi xóa cookie.
- Cả hai cần đăng nhập và CSRF; `change-password` dùng chung bộ giới hạn tần suất với đăng nhập (chống dò mật khẩu hiện tại).

**Chống đua.** Băm mật khẩu (chậm) làm ngoài transaction. Khi ghi, câu UPDATE có điều kiện `password_hash = <hash đã kiểm>`: nếu hai yêu cầu đổi cùng lúc, chỉ một yêu cầu thắng, yêu cầu còn lại nhận `CURRENT_PASSWORD_INVALID`.

**Giao diện.** Trang `/account` (email ở thanh đầu trang là liên kết tới đây): form đổi mật khẩu (có ô nhập lại), vùng "Đăng xuất khỏi mọi thiết bị" có bước xác nhận. Lỗi sai mật khẩu hiện tại gắn vào đúng ô; lỗi máy chủ hiện thông báo chung và giữ nội dung đã nhập; thành công thì xóa sạch các ô.

**Đã kiểm chứng.** Backend 17 test (giữ phiên hiện tại, xóa phiên khác, không đụng người khác, sai mật khẩu, bảng kiểm dữ liệu, 401/403, không lộ hash, đua hai yêu cầu); frontend 11 test; E2E 3 kịch bản hai thiết bị. Đã đột biến thử 4 lỗi phía backend (xóa luôn phiên hiện tại, giữ phiên khác, bỏ điều kiện hash, bỏ kiểm mật khẩu hiện tại), test đều bắt được.

**Giới hạn.** Chưa có quên mật khẩu qua email (chưa gửi email thật) và chưa có danh sách thiết bị đang đăng nhập để xóa từng phiên.
