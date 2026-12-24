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

## 5. Tệp đính kèm công việc

**Quy tắc**
- Loại cho phép: PNG, JPEG, GIF, WebP, PDF, văn bản thuần (`text/plain`). Tối đa 5 MiB mỗi tệp, 20 tệp (chưa xóa) mỗi công việc.
- Quyền: mọi thành viên xem và tải được; owner/admin/member tải lên; xóa = người tải lên (vẫn phải là writer) hoặc owner/admin. Nhóm, dự án hoặc công việc đã lưu trữ thì không thêm/xóa được (409).
- Thứ tự lỗi như bình luận: nhóm (404) → vai trò (403) → công việc (404) → lưu trữ (409) → nội dung tệp (400/415/413) → quá 20 tệp (409).

**Cách tải lên (khác các API trước).** Không dùng multipart, không thêm thư viện: body là **nhị phân thô**, `Content-Type` là loại tệp, tên tệp nằm ở header `X-File-Name` (đã `encodeURIComponent`). Vì vậy route này được miễn bộ đọc JSON (`security.ts`), nhưng **vẫn** phải qua Origin, marker `X-TeamBoard-Client`, giới hạn tần suất, đăng nhập và CSRF. Một form HTML của trang lạ không gửi được header tự đặt nên không giả mạo được yêu cầu này; test kiểm cả Origin lạ, thiếu marker, thiếu/sai CSRF.

**Chống tệp độc hại**
- Không tin `Content-Type` do trình duyệt khai: kiểm "chữ ký" đầu tệp (PNG, JPEG, GIF, WebP, `%PDF-`); văn bản phải là UTF-8 hợp lệ, không có byte NUL. Đuôi tên tệp phải khớp loại đã khai (ví dụ `text/plain` chỉ nhận `.txt`, `.log`, `.md`, `.csv`). SVG và HTML không nằm trong danh sách (có thể chứa script).
- Tên trên đĩa luôn là UUID do máy chủ sinh, không dùng tên người dùng đặt nên không có path traversal. Tên người dùng đặt chỉ để hiển thị: bỏ đường dẫn (`../`, `C:\`), ký tự điều khiển và `" < > | : * ?`, cắt còn 200 ký tự.
- Tải về luôn là `Content-Disposition: attachment` (kèm `filename*` UTF-8), `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`. Tệp người dùng không bao giờ được chạy trong trang trên origin của ứng dụng.
- Giới hạn 5 MiB do `express.raw` chặn khi đang đọc (413 `BODY_TOO_LARGE`), không đọc hết rồi mới từ chối.

**Dữ liệu.** Bảng `task_attachments` (migration 0009): metadata, CHECK độ dài tên và kích thước, xóa mềm. Nội dung nằm ở thư mục `UPLOAD_DIR` (mặc định `uploads/`, gitignore; E2E dùng `uploads-e2e/`, test backend dùng thư mục tạm).

**Chống đua và mồ côi.** Kiểm số lượng và chèn nằm trong cùng transaction đã khóa nhóm: 10 yêu cầu song song khi còn 5 chỗ chỉ thành công đúng 5. Ghi đĩa trong transaction; nếu transaction lỗi sau khi ghi thì xóa tệp vừa ghi. Xóa: đánh dấu `deleted_at` rồi xóa tệp sau commit (lỗi xóa đĩa không làm hỏng thao tác).

**Giao diện.** Mục "Tệp đính kèm" ở trang chi tiết công việc: danh sách (tên, kích thước, người tải, giờ), liên kết tải về, ô chọn tệp, chặn sớm tệp rỗng/quá 5 MB/sai loại (máy chủ vẫn kiểm lại), xóa có xác nhận, khóa ô chọn khi đủ 20 tệp, ẩn nút theo vai trò và trạng thái lưu trữ.

**Đã kiểm chứng.** Backend 35 test (đủ 6 loại, 8 kiểu tệp xấu, 5 MiB đúng/vượt, làm sạch tên, 20 tệp, đua song song, quyền, lưu trữ, nhóm khác, tệp mất trên đĩa, header tải về, CSRF/Origin); frontend 24 test; E2E 4 kịch bản (tải lên – tải về đúng nội dung – xóa, header tải về, ba vai trò, lưu trữ). Đột biến thử 8 lỗi (bỏ kiểm chữ ký, bỏ giới hạn 20, bỏ quyền xóa, bỏ nosniff ở backend; bỏ chặn kích thước, bỏ quyền nút xóa, bỏ mã hóa tên, sai Content-Type ở frontend), test đều bắt được.

**Giới hạn.** Chưa quét virus; chưa xem trước ảnh (chỉ tải về); tệp lưu trên đĩa của một máy nên khi chạy nhiều máy chủ cần chuyển sang lưu trữ đối tượng (S3...); xóa tệp mồ côi do sự cố giữa chừng (máy chủ chết đúng lúc ghi xong, chưa commit) chưa có công cụ dọn định kỳ.

## 6. Nhật ký hoạt động

**Vì sao.** Thông báo (mục 3) chỉ báo cho người liên quan và biến mất khi bị gỡ khỏi nhóm; chưa có chỗ nào trả lời "ai đã làm gì với công việc này, khi nào". Nhật ký trả lời câu đó cho mọi thành viên.

**Ghi gì.** Một dòng cho mỗi sự kiện đã xảy ra: tạo việc, đổi trạng thái (kể cả kéo sang cột khác trên bảng), đổi người được giao, đổi tiêu đề, sửa mô tả, đổi hạn, lưu trữ, khôi phục, bình luận, thêm tệp, xóa tệp.
- Sửa nhiều trường một lần ghi **mỗi trường thật sự đổi một dòng** (so sánh việc trước và sau); gửi lại đúng giá trị cũ, hoặc kéo thẻ trong cùng một cột, không ghi gì.
- Chi tiết chỉ là chuỗi ngắn chụp tại thời điểm đó (trạng thái cũ/mới, email người giao cũ/mới, ngày hạn, tên tệp, tiêu đề lúc tạo). **Không chép nội dung mô tả hay bình luận** vào nhật ký.
- Ghi trong cùng transaction với thao tác (như thông báo): thao tác lỗi (sai version, thiếu quyền, đã lưu trữ) không để lại dòng nào, thao tác thành công chắc chắn có dòng.

**Xem.** Mọi thành viên, kể cả viewer. Người ngoài nhóm, người đã rời nhóm và task của nhóm khác đều là 404.

| Method | Path | Kết quả |
|---|---|---|
| GET | `/api/workspaces/:w/tasks/:t/activity?page&limit` | 200, mới nhất trước, limit tối đa 50 (mặc định 20) |
| GET | `/api/workspaces/:w/activity?page&limit` | 200, hoạt động của cả nhóm kèm tiêu đề việc |

Không có route POST/PATCH/DELETE: nhật ký chỉ ghi từ bên trong các thao tác nghiệp vụ (test xác nhận gọi các method đó trả 404).

**Thứ tự.** Cột `seq` tự tăng (identity). `created_at` không đủ vì `now()` trong một transaction luôn giống nhau, nên các sự kiện của một lần sửa sẽ lẫn thứ tự; lỗi này đã gặp khi viết test và là lý do có migration 0011.

**Giao diện.** Mục "Lịch sử hoạt động" ở trang chi tiết công việc (có phân trang) và "Hoạt động gần đây" (10 dòng, có liên kết tới việc) ở trang nhóm. Câu mô tả sinh ở frontend từ loại sự kiện (`describe.ts`), văn bản thuần. Mọi thao tác ghi (sửa việc, kéo thả, bình luận, tệp) làm cache nhật ký cũ đi nên lịch sử tự cập nhật không cần tải lại trang (E2E bắt được lỗi quên làm mới này).

**Đã kiểm chứng.** Backend 15 test (từng loại sự kiện, sửa nhiều trường, giá trị giữ nguyên, kéo cùng cột, thao tác lỗi, quyền xem, không có route ghi, phân trang, nhóm khác, rời nhóm, hai người sửa đồng thời); frontend 12 test (câu mô tả, trạng thái trống/lỗi/phân trang, HTML hiển thị như chữ); E2E 2 kịch bản (hai người, đúng thứ tự và đúng người; viewer đọc được). Đột biến thử 7 lỗi (luôn ghi đổi trạng thái, bỏ ghi khi sửa, bỏ lọc nhóm, đảo thứ tự, sai định dạng ngày, sai câu đổi người giao, bỏ khóa nút phân trang), test đều bắt được (một lỗi đầu tiên lọt, đã bổ sung test hai đầu phân trang).

**Giới hạn.** Chưa có nhật ký cho thao tác cấp nhóm hoặc dự án (đổi vai trò, mời, lưu trữ dự án), chỉ cho công việc; chưa lọc theo loại hoặc người; không xóa/ẩn theo thời gian (bảng sẽ lớn dần); email là bản chụp tại thời điểm ghi nên không cập nhật nếu sau này cho đổi email.

## 7. Tổng quan nhóm

**Vì sao.** Trang nhóm chỉ liệt kê dự án; chưa có cái nhìn "nhóm đang thế nào": bao nhiêu việc đang mở, bao nhiêu quá hạn, ai chưa được giao.

**API.** `GET /api/workspaces/:w/summary?today=YYYY-MM-DD` (chỉ đọc, mọi thành viên kể cả viewer; người ngoài nhóm 404). Trả `projects`, `tasks {todo, inProgress, done, total}`, `overdue`, `unassigned`, `mine {open, overdue}`.

**Quy tắc đếm**
- Chỉ tính việc **đang hoạt động**: chưa lưu trữ **và** thuộc dự án chưa lưu trữ; chỉ đếm dự án chưa lưu trữ. Nhóm đã lưu trữ vẫn xem được (chỉ đọc).
- "Quá hạn" = có hạn nhỏ hơn hôm nay và **chưa hoàn thành**; hạn đúng hôm nay chưa quá hạn. "Chưa giao" cũng không tính việc đã hoàn thành.
- `today` do **client gửi** (ngày lịch theo giờ máy người xem, bắt buộc đúng định dạng và là ngày có thật). Máy chủ không đoán múi giờ: người ở UTC+7 lúc 23:30 vẫn thấy đúng "hôm nay" của họ. So sánh ngày thuần (`date < date`), không đi qua Date nên không lệch.
- Một câu SQL với `count(*) FILTER (...)` lấy toàn bộ số trong một lượt quét, thay vì nhiều truy vấn đếm.

**Giao diện.** Mục "Tổng quan" đầu trang nhóm: 8 ô số (quá hạn tô đỏ khi > 0) và liên kết "Xem việc của tôi". Khóa cache nằm dưới khóa task của nhóm nên sửa việc, kéo thả, lưu trữ dự án, đổi thành viên đều làm số tự cập nhật.

**Đã kiểm chứng.** Backend 12 test (nhóm trống, đủ các loại số, ranh giới ngày, lưu trữ việc/dự án, tách nhóm, quyền, bảng kiểm tham số, nhóm lưu trữ); frontend 5 test (nhãn–số, `today` theo giờ máy lúc 23:30, màu cảnh báo, lỗi); E2E 2 kịch bản. Đột biến thử 5 lỗi (`<` thành `<=`, bỏ lọc việc lưu trữ, bỏ lọc nhóm, "chưa giao" tính cả việc xong, lọt một lỗi đầu tiên đã bổ sung test), test đều bắt được.

**Giới hạn.** Chưa có biểu đồ hay xu hướng theo thời gian; số liệu theo thời điểm tải trang (không tự làm mới nếu người khác đổi việc khi mình đang xem, trừ khi tải lại hoặc thao tác).
