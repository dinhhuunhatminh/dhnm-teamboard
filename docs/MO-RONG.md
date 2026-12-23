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
