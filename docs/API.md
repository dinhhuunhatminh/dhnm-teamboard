# TeamBoard — hợp đồng API MVP

Phiên bản thiết kế 0.1, phần 4 chặng 2. Nguồn hành vi: [THIET-KE.md](THIET-KE.md), dữ liệu: [DU-LIEU.md](DU-LIEU.md), transaction/phiên: [TRANSACTION.md](TRANSACTION.md).

Đây là hợp đồng dự kiến cho frontend/backend, chưa có endpoint được triển khai hoặc test thật. Không thực thi các ví dụ như API đang tồn tại. Khi code, schema Zod và test phải khớp hợp đồng này; thay đổi phải cập nhật tài liệu.

## 1. Quy ước chung

- Base path `/api`; giữ tiền tố này từ proxy tới Express. URL frontend `/w/...` khác URL API `/api/workspaces/...`.
- Request/response JSON dùng camelCase, id là UUID, timestamp ISO 8601 UTC, ngày lịch YYYY-MM-DD không chuyển thành giờ UTC.
- JSON request bắt buộc là object; body schema strict: field ngoài danh sách trả 400, không âm thầm nhận role/createdBy/workspaceId từ client.
- Giới hạn JSON body 100 KiB; quá lớn 413; JSON hỏng 400; sai Content-Type trên mutation 415. Không dùng multipart trong MVP.
- Mọi query chỉ nhận khóa được mô tả và mỗi khóa tối đa một giá trị. Unknown key, mảng/object hoặc lặp query trả 400. Không bỏ qua sort/filter sai.
- ID path sai định dạng trả 400; id hợp lệ nhưng không tồn tại/ngoài scope trả 404. API không tin id khó đoán là cơ chế quyền.
- Thành công một đối tượng trả `{ "data": ... }`; list trả `{ "data": [...], "meta": ... }`; 204 không có body.
- Lỗi dùng cấu trúc mục 4, không trả HTML/SQL/stack. Đường API không tồn tại trả JSON 404; method không hỗ trợ trên đường đã biết trả 405 kèm Allow.
- Response API riêng tư và response có token dùng Cache-Control: no-store, không ETag cache ở MVP. Log bỏ query/body/cookie/CSRF/token; X-Request-Id do server tạo được trả trên mọi response.
- Role viết tắt: R = mọi thành viên; W = owner/admin/member; A = owner/admin; O = owner. Đây chỉ là ký hiệu tài liệu, không phải role mới trong DB.
- Trừ hai health route và register/login, mọi route yêu cầu phiên. Mutation còn phải qua Origin/client header/CSRF theo mục 2. Quyền workspace phải đọc lại sau khóa cho đường ghi.

## 2. Cookie, bootstrap và request headers

### Mutation

Áp dụng POST/PATCH/DELETE trong tài liệu:

```http
Content-Type: application/json
X-TeamBoard-Client: web
X-CSRF-Token: <giá trị của phiên hiện tại>
Origin: <origin frontend được cấu hình>
```

Browser tự đặt Origin và gửi cookie; React không tự gán Origin. fetch wrapper dùng credentials phù hợp (ưu tiên include để bài khác origin cũng rõ). Khi không có dữ liệu nghiệp vụ, body vẫn là `{}`; DELETE member/logout dùng body `{}`. Register/login không cần X-CSRF-Token vì chưa có phiên, nhưng vẫn yêu cầu Origin/JSON/X-TeamBoard-Client.

Origin thiếu/null/sai → 403 ORIGIN_NOT_ALLOWED; client marker thiếu/sai → 403 CLIENT_HEADER_REQUIRED. JSON type sai → 415 UNSUPPORTED_MEDIA_TYPE. Phiên thiếu/sai/hết hạn → 401 AUTH_REQUIRED; CSRF thiếu/sai → 403 CSRF_INVALID. Middleware có thể chặn Origin/rate/body trước kiểm phiên; không hứa một thứ tự lỗi duy nhất khi cùng request sai nhiều điều kiện.

Cookie production `__Host-teamboard_session`: HttpOnly, Secure, SameSite=Lax, Path=/, không Domain; dev HTTP localhost dùng cookie dev theo TRANSACTION.md. Không nhận token đăng nhập qua body/query/Authorization Bearer ở MVP. Chỉ backend đặt/xóa cookie.

### Bootstrap GET /api/auth/session

```json
{
  "data": {
    "user": {
      "id": "11111111-1111-4111-8111-111111111111",
      "email": "an@example.com",
      "createdAt": "2026-11-29T03:00:00.000Z"
    },
    "csrfToken": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "expiresAt": "2026-12-06T03:00:00.000Z"
  }
}
```

Token ví dụ chỉ là dữ liệu minh họa, không dùng làm token thật. Bootstrap không gia hạn phiên, không xoay CSRF mỗi lần đọc. React giữ user/CSRF trong RAM; cookie token và hash không xuất trong JSON. Login thành công trả cùng shape này và Set-Cookie. Register thành công chỉ trả UserPublic, chưa tạo phiên.

GET bootstrap có Origin lạ bị 403; không có Origin trên same-origin GET vẫn được kiểm session. OPTIONS chỉ xử lý CORS, không cần phiên/CSRF và không chạy nghiệp vụ. CORS credentials chỉ cho exact origin, Vary: Origin, expose X-Request-Id/Retry-After; cho phép Content-Type/X-TeamBoard-Client/X-CSRF-Token. Không wildcard hoặc JSONP.

## 3. Kiểu dữ liệu công khai

Ký hiệu dưới đây là mô tả TypeScript để đọc; chưa tạo file types. Các thuộc tính không có `?` luôn xuất hiện, kể cả giá trị null.

```ts
type Role = "owner" | "admin" | "member" | "viewer";
type TaskStatus = "todo" | "in_progress" | "done";
type InvitationStatus = "pending" | "accepted" | "revoked" | "expired";

type UserPublic = { id: string; email: string; createdAt: string };
type UserSummary = { id: string; email: string };

type Workspace = {
  id: string; name: string; role: Role;
  archivedAt: string | null; createdAt: string; updatedAt: string;
}; // role luôn là role của người đang gọi trong workspace đó

type Member = {
  workspaceId: string; user: UserSummary; role: Role; joinedAt: string;
};

type Project = {
  id: string; workspaceId: string; name: string; description: string;
  createdBy: UserSummary; archivedAt: string | null;
  effectiveArchived: boolean; version: number;
  createdAt: string; updatedAt: string;
};

type Task = {
  id: string; workspaceId: string; projectId: string;
  projectName: string; title: string; description: string; status: TaskStatus;
  createdBy: UserSummary; assignee: UserSummary | null; dueDate: string | null;
  archivedAt: string | null; effectiveArchived: boolean;
  version: number; createdAt: string; updatedAt: string;
};

type Invitation = {
  id: string; workspaceId: string; email: string;
  role: "admin" | "member" | "viewer"; invitedBy: UserSummary;
  status: InvitationStatus; createdAt: string; expiresAt: string;
  resolvedAt: string | null; acceptedBy: UserSummary | null;
  canAccept: boolean;
};
```

- Project/Task.effectiveArchived tính từ cờ riêng hoặc bất kỳ cha lưu trữ. archivedAt chỉ thể hiện cờ riêng, không ghi đè cờ con khi lưu trữ cha.
- Invitation.status là trạng thái lưu DB, không tự đổi khi thời gian trôi. canAccept tính tại thời điểm đọc: pending + chưa hết hạn + inviter còn quyền + nhóm hoạt động. Với list quản trị nó thể hiện điều kiện lời mời, không khẳng định actor quản trị là người nhận đúng email.
- Không trả passwordHash/tokenHash/cookie token/CSRF trong các DTO nghiệp vụ; CSRF chỉ ở response auth. Không trả token mời trong list/detail.
- Creator và assignee hiển thị bằng summary để UI không cần một query cho mỗi dòng. Repository JOIN hoặc batch, tránh N+1. Creator cũ rời nhóm vẫn tồn tại; đây là thông tin tác giả công việc, không cấp quyền truy cập mới.
- Response list và detail dùng cùng DTO ở MVP; tối ưu bỏ description khỏi list nếu có số đo sẽ là thay đổi contract được ghi lại.

## 4. Cấu trúc lỗi và cách UI xử lý

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Dữ liệu không hợp lệ",
    "fields": [{ "path": "title", "message": "Tiêu đề không được rỗng" }],
    "requestId": "22222222-2222-4222-8222-222222222222"
  }
}
```

fields chỉ có cho VALIDATION_ERROR; path là tên JSON field (query có tiền tố `query.`, path param có `params.`), không echo giá trị hoặc mật khẩu. message tiếng Việt để hiển thị, frontend rẽ nhánh bằng code; requestId khớp X-Request-Id. Không trả raw Zod issues có thể lộ dữ liệu.

| HTTP | Code | Ý nghĩa / UI |
|---|---|---|
| 400 | VALIDATION_ERROR | Sai schema/query/path; hiện lỗi field và giữ form |
| 400 | INVALID_JSON | JSON hỏng, thông báo cố định |
| 400 | ASSIGNEE_INVALID | Không phải writer cùng nhóm; lỗi ở assigneeUserId, không tiết lộ người ngoài nhóm |
| 400 | INVITATION_INVALID | Token sai/không có/hết hạn/revoked/accepted, sai email hoặc inviter mất quyền; thông báo chung |
| 401 | AUTH_REQUIRED | Phiên không dùng được; bỏ cache riêng tư, về login |
| 401 | INVALID_CREDENTIALS | Login email/mật khẩu sai, thông báo chung |
| 403 | FORBIDDEN | Thành viên nhưng không có quyền thao tác |
| 403 | ORIGIN_NOT_ALLOWED / CLIENT_HEADER_REQUIRED / CSRF_INVALID | Bị lớp bảo vệ từ chối; CSRF_INVALID tải lại bootstrap nhưng không tự gửi lại mutation |
| 404 | NOT_FOUND | Không tồn tại hoặc ngoài workspace/scope; cùng một thông báo |
| 405 | METHOD_NOT_ALLOWED | Method không hỗ trợ, kèm Allow |
| 409 | EMAIL_TAKEN | Email đăng ký đã tồn tại; đánh đổi lộ email được chấp nhận ở lab |
| 409 | ALREADY_AUTHENTICATED | Login khi có phiên hợp lệ; logout trước khi đổi tài khoản |
| 409 | VERSION_CONFLICT | Version cũ; giữ form, GET lại detail để người dùng xem xét; không trả version mới từ dữ liệu ngoài scope |
| 409 | WORKSPACE_ARCHIVED / PROJECT_ARCHIVED / TASK_ARCHIVED | Cha/đối tượng lưu trữ chặn thao tác |
| 409 | ALREADY_ARCHIVED / NOT_ARCHIVED | Trạng thái riêng không phù hợp với archive/restore yêu cầu |
| 409 | OWNER_TRANSFER_REQUIRED | Không rời/hạ/xóa owner qua đường thông thường |
| 409 | OWNER_UNCHANGED | Chuyển owner cho chính mình |
| 409 | ALREADY_MEMBER | Mời/nhận lời mời cho người đã là thành viên; không đổi role |
| 409 | INVITATION_ALREADY_ACCEPTED | Hủy lời mời đã nhận; muốn thu hồi quyền phải quản lý membership |
| 409 | USE_LEAVE_ENDPOINT | Actor dùng DELETE members/:self; dùng route leave riêng |
| 413 | BODY_TOO_LARGE | Vượt 100 KiB |
| 415 | UNSUPPORTED_MEDIA_TYPE | Mutation không gửi application/json |
| 429 | RATE_LIMITED | Kèm Retry-After giây và RateLimit-Limit/Remaining/Reset; UI đợi |
| 503 | TEMPORARILY_UNAVAILABLE | Timeout khóa/DB, cạn retry deadlock/serialization; giữ form, không tự lặp POST |
| 500 | INTERNAL_ERROR | Thông báo chung; log nội bộ kèm request id |

Khi đúng phiên và body nhưng cùng có nhiều lỗi nghiệp vụ: kiểm membership actor/scope trước khi tiết lộ target, sau đó role, trạng thái cha/đối tượng, version và dữ liệu liên quan. Field assignee hợp lệ về UUID nhưng sai nghiệp vụ dùng ASSIGNEE_INVALID thay vì báo tài khoản bên ngoài có tồn tại.

Mất mạng/timeout browser không có response code để kết luận chưa commit. UI báo chưa xác định và tải lại dữ liệu; không giả là INTERNAL_ERROR đã rollback. fetch wrapper phải kiểm response.ok, bỏ parse body khi 204.

## 5. Validation và PATCH

| Field | Quy tắc |
|---|---|
| email | string, trim/chữ thường, định dạng email hợp lệ, ≤254 |
| password register | string, 8–128, không trim |
| password login | string, 1–128, không trim |
| name workspace/project | trim, 1–100 |
| description project | string ≤2.000, mặc định chuỗi rỗng khi tạo |
| title task | trim, 1–120 |
| description task | string ≤5.000, mặc định chuỗi rỗng khi tạo |
| status task | todo / in_progress / done, mặc định todo khi tạo |
| assigneeUserId | UUID hoặc null; mặc định null khi tạo |
| dueDate | ngày lịch thực YYYY-MM-DD, năm 0001–9999 hoặc null; mặc định null, được quá khứ |
| version | số JSON nguyên 1..2147483647, không coerce chuỗi body |
| token mời | string 64 ký tự hex thường, không trim; sai shape VALIDATION_ERROR, đúng shape nhưng vô hiệu INVITATION_INVALID |

Giới hạn chuỗi nội dung/name/title tính theo Unicode code point để khớp char_length PostgreSQL; khi chọn phiên bản Zod phải kiểm hoặc bổ sung validator đếm phù hợp. Trim trong Zod có thể rộng hơn btrim DB; DB chỉ là lớp kiểm thêm, không thay thế chuẩn hóa API. Email normalize phải kiểm thử giữa ứng dụng và DB; không tự đưa quy tắc locale khác vào truy vấn login.

PATCH bỏ field nghĩa là giữ nguyên; null chỉ hợp lệ với assigneeUserId/dueDate. Xóa mô tả gửi `"description":""`, không gửi null. PATCH task/project phải có version và ít nhất một field được sửa; chỉ `{version}` hoặc `{}` trả 400. Actor/creator/id/workspace/project của task không sửa qua body. Workspace PATCH chỉ có name, không version ở MVP.

Khi version đạt trần integer, không tăng tràn: rollback và báo INTERNAL_ERROR, ghi log để xử lý; không reset version âm thầm. Đây là trường hợp vận hành rất hiếm, không hợp thức hóa ghi sai version.

## 6. Phân trang, tìm kiếm và trạng thái lưu trữ

Mọi list chấp nhận page/limit; page là chuỗi số nguyên dạng decimal 1..100000, limit 1..100, mặc định page=1/limit=20. Không nhận số mũ, số thực, số âm hoặc chuỗi rỗng. Trang vượt dữ liệu trả 200 với data rỗng.

```json
{
  "data": [],
  "meta": { "page": 1, "limit": 20, "total": 0, "totalPages": 0 }
}
```

total là số dòng khớp quyền và bộ lọc trước phân trang; totalPages=ceil(total/limit). COUNT và items có thể lệch nhẹ nếu đọc hai statement lúc dữ liệu thay đổi; không hứa snapshot xuyên các trang. Không dùng X-Total-Count như Notes API: TeamBoard có meta trong JSON.

### Bộ lọc từng list

| List | Query thêm ngoài page/limit |
|---|---|
| Workspace của tôi | archive=active/archived/all (default active), q tên trim ≤100; thứ tự createdAt desc, id desc cố định |
| Project của workspace | archive như trên theo effectiveArchived, q tên ≤100; thứ tự createdAt desc, id desc cố định |
| Thành viên | role=owner/admin/member/viewer tùy chọn; thứ tự joinedAt asc, userId asc cố định |
| Lời mời | status=pending/accepted/revoked/expired/all, default pending; thứ tự createdAt desc, id desc cố định |
| Task trong project hoặc workspace | q title ≤100, status=todo/in_progress/done tùy chọn, assignee=UUID/me/unassigned tùy chọn, archive=active/archived/all default active, sort=createdAt/updatedAt/title/dueDate default createdAt, order=asc/desc default desc |

Không truyền status/assignee nghĩa là không lọc field đó; không dùng string "all" cho task status hoặc assignee. q rỗng sau trim tương đương không tìm kiếm. Tìm tên/title không phân biệt hoa thường bằng ILIKE tham số hóa, thoát %, _, backslash thành ký tự thường; chưa hứa tìm bỏ dấu tiếng Việt. sort title dùng lower(title) theo collation DB; không hứa giống thứ tự từ điển của browser.

Task sort mọi cột dùng id cùng chiều để phá hòa; dueDate dùng NULLS LAST cả asc/desc. Tên cột/chiều lấy từ whitelist backend, không ghép client trực tiếp. Query assignee UUID không thuộc nhóm cho kết quả rỗng, không trả thông tin user ngoài nhóm.

archive ở project/task xét trạng thái hiệu lực:

- active: bản thân và các cha đều chưa lưu trữ.
- archived: bản thân hoặc ít nhất một cha lưu trữ.
- all: cả hai.

Workspace chỉ có trạng thái riêng. Trong workspace đã lưu trữ, mặc định project/task active trả danh sách rỗng; UI muốn xem dùng archived/all, vẫn kiểm membership. Detail của người còn quyền vẫn đọc được và có effectiveArchived=true. Khôi phục cha không thay cờ lưu trữ riêng của con.

List invitations.status là trạng thái DB, pending có thể chứa lời mời quá hạn (canAccept=false), expired chỉ chứa dòng đã được chuyển expired. Không GET nào tự đổi trạng thái để hợp thức hóa bộ lọc. Admin chỉ xem invitation role member/viewer; owner xem mọi role, tổng meta cũng theo phạm vi này. Viewer/member không được xem danh sách email mời.

## 7. Endpoint auth và health

Tất cả path bên dưới viết đầy đủ. Quy ước response dùng DTO tại mục 3; `{data: X}` là mô tả, không phải raw JSON để gửi.

| Method | Path | Input | Thành công | Quyền / lỗi riêng |
|---|---|---|---|---|
| GET | /api/health/live | Không query/body | 200 `{data:{ok:true}}` | Public, không query DB |
| GET | /api/health/ready | Không query/body | 200 `{data:{ok:true}}` | Public, kiểm DB/schema có timeout; chưa sẵn sàng 503 TEMPORARILY_UNAVAILABLE, không lộ chi tiết |
| POST | /api/auth/register | `{email,password}` | 201 `{data:UserPublic}` | Chưa tự tạo phiên; EMAIL_TAKEN |
| POST | /api/auth/login | `{email,password}` | 200 bootstrap + Set-Cookie | INVALID_CREDENTIALS, ALREADY_AUTHENTICATED |
| GET | /api/auth/session | Không query/body | 200 bootstrap mục 2 | AUTH_REQUIRED |
| POST | /api/auth/logout | `{}` | 204 + clear cookie | Phiên/CSRF hiện tại; AUTH_REQUIRED nếu đã mất/hết hạn |

Rate limiter chung 120/phút/IP, register/login dùng thêm limiter chung nhóm auth 10/phút/IP. Các giá trị từ config, có cấu hình test riêng; trước scale phải thiết kế limiter chia sẻ. Health bỏ qua limiter người dùng để probe không cạnh tranh budget request, nhưng phải có timeout và không xuất dữ liệu riêng tư.

## 8. Endpoint workspace và thành viên

Các route có :workspaceId yêu cầu membership; không có membership trả 404 trước khi lộ dữ liệu nhóm. Mọi mutation dùng transaction phần 3, trừ tạo nhóm chưa có dòng cha để khóa.

| Method | Path | Input | Thành công | Quyền / lỗi riêng |
|---|---|---|---|---|
| GET | /api/workspaces | Query mục 6 | 200 list Workspace | Chỉ nhóm của actor |
| POST | /api/workspaces | `{name}` | 201 `{data:Workspace}` | Người đã login; role response owner |
| GET | /api/workspaces/:workspaceId | Không query/body | 200 `{data:Workspace}` | R, kể cả lưu trữ |
| PATCH | /api/workspaces/:workspaceId | `{name}` | 200 `{data:Workspace}` | A, nhóm hoạt động |
| POST | /api/workspaces/:workspaceId/archive | `{}` | 200 `{data:Workspace}` | O; ALREADY_ARCHIVED |
| POST | /api/workspaces/:workspaceId/restore | `{}` | 200 `{data:Workspace}` | O; NOT_ARCHIVED |
| POST | /api/workspaces/:workspaceId/transfer-owner | `{userId:UUID}` | 200 `{data:{workspace:Workspace,owner:Member}}` | O, nhóm hoạt động; OWNER_UNCHANGED, target ngoài nhóm 404; workspace.role của actor trở thành admin |
| POST | /api/workspaces/:workspaceId/leave | `{}` | 204 | Non-owner, cả nhóm lưu trữ; OWNER_TRANSFER_REQUIRED |
| GET | /api/workspaces/:workspaceId/members | Query mục 6 | 200 list Member | R, kể cả lưu trữ |
| PATCH | /api/workspaces/:workspaceId/members/:userId/role | `{role:"admin" hoặc "member" hoặc "viewer"}` | 200 `{data:Member}` | O mọi non-owner; admin chỉ member/viewer; owner target OWNER_TRANSFER_REQUIRED |
| DELETE | /api/workspaces/:workspaceId/members/:userId | `{}` | 204 | O xóa non-owner; admin chỉ xóa member/viewer; actor tự xóa USE_LEAVE_ENDPOINT; owner target OWNER_TRANSFER_REQUIRED |

Đổi role/xóa member chỉ trong workspace hoạt động. Target ngoài nhóm trả 404 sau kiểm quyền actor; role owner trong PATCH là VALIDATION_ERROR, chuyển owner chỉ qua route riêng. Owner không tự hạ mình; admin không tự nâng admin hoặc hạ/xóa admin khác.

PATCH role gửi đúng role hiện tại, nếu actor có quyền quản lý target, trả 200 không thay joinedAt/không bỏ assignee. Nếu role thay thành viewer thì bỏ assignee/tăng version task theo TRANSACTION.md. Response không cần trả mọi task bị thay; frontend invalidate task queries trong nhóm.

## 9. Endpoint lời mời

| Method | Path | Input | Thành công | Quyền / lỗi riêng |
|---|---|---|---|---|
| GET | /api/workspaces/:workspaceId/invitations | Query mục 6 | 200 list Invitation | A; admin chỉ thấy role member/viewer |
| POST | /api/workspaces/:workspaceId/invitations | `{email,role:"admin" hoặc "member" hoặc "viewer"}` | 201 `{data:{invitation:Invitation,acceptUrl:string}}` | O cấp mọi role mời; admin chỉ member/viewer; ALREADY_MEMBER; nhóm hoạt động |
| POST | /api/workspaces/:workspaceId/invitations/:invitationId/revoke | `{}` | 200 `{data:Invitation}` | Quyền tương ứng role mời; nhóm hoạt động; invitation ngoài nhóm 404 |
| POST | /api/invitations/accept | `{token}` | 200 `{data:{workspace:Workspace,membership:Member}}` | Phiên + CSRF, email đúng, nhóm hoạt động, inviter còn quyền; INVITATION_INVALID / ALREADY_MEMBER |

POST create cũng là hành động mời lại: thay pending cũ và INSERT invitation mới/token mới; response 201 vì tạo dòng mới. Không sửa role/link của dòng đã gửi rồi tái dùng token. Nếu pending cũ là admin, actor admin không được revoke/thay nó qua create dù role yêu cầu mới là member: trả FORBIDDEN; chỉ owner quản lý lời mời admin. Điều này bổ sung kiểm quyền trên cả pending cũ trong transaction.

revoke: pending hợp lệ chuyển revoked; pending quá hạn ghi expired, resolvedAt lấy mốc DB xử lý, trả 200; revoked/expired sẵn trả 200 không đổi; accepted trả 409 INVITATION_ALREADY_ACCEPTED (không thu hồi membership qua revoke). Admin vẫn phải có quyền đối với role của invitation trước khi đọc/trả DTO.

acceptUrl do server xây từ origin frontend đã cấu hình, không lấy Host hoặc returnUrl tự do từ request:

```text
https://frontend.example/invitations/accept#token=TOKEN_NGAU_NHIEN
```

Đây là URL minh họa, không có token dùng được. Frontend giữ token mời tạm sessionStorage nếu qua login, xóa khi nhận/hủy; không log analytics URL đầy đủ. Không có public preview endpoint trả email/workspace chỉ dựa token. Khi INVITATION_INVALID, thông báo gồm khả năng sai tài khoản/hết hạn và lối login đúng tài khoản, không echo email người nhận thực sự.

Đã có membership khi token còn pending và email khớp thì ALREADY_MEMBER; không consume/đổi role, không tạo dòng trùng. Token đã accepted dùng lại vẫn INVITATION_INVALID, không giả thành lần nhận thành công thứ hai.

## 10. Endpoint project

| Method | Path | Input | Thành công | Quyền / điều kiện |
|---|---|---|---|---|
| GET | /api/workspaces/:workspaceId/projects | Query mục 6 | 200 list Project | R |
| POST | /api/workspaces/:workspaceId/projects | `{name,description?}` | 201 `{data:Project}` | A; workspace hoạt động, version mặc định 1 |
| GET | /api/workspaces/:workspaceId/projects/:projectId | Không query/body | 200 `{data:Project}` | R, đúng scope, kể cả lưu trữ |
| PATCH | /api/workspaces/:workspaceId/projects/:projectId | `{version,name?,description?}` | 200 `{data:Project}` | A; cha/đối tượng hoạt động; VERSION_CONFLICT |
| POST | /api/workspaces/:workspaceId/projects/:projectId/archive | `{version}` | 200 `{data:Project}` | A; workspace hoạt động, project chưa lưu trữ riêng |
| POST | /api/workspaces/:workspaceId/projects/:projectId/restore | `{version}` | 200 `{data:Project}` | A; workspace hoạt động, project đã lưu trữ riêng |

PATCH/archive/restore thành công tăng version và updatedAt, kể cả PATCH gửi giá trị giống trước nếu request có field hợp lệ. Đã lưu trữ riêng archive lại trả ALREADY_ARCHIVED; chưa lưu trữ riêng restore trả NOT_ARCHIVED; workspace lưu trữ luôn chặn mutation con bằng WORKSPACE_ARCHIVED. UI dùng DTO mới trả về, không tự tăng version bằng suy đoán.

## 11. Endpoint task

| Method | Path | Input | Thành công | Quyền / điều kiện |
|---|---|---|---|---|
| GET | /api/workspaces/:workspaceId/projects/:projectId/tasks | Query task mục 6 | 200 list Task | R, project đúng scope |
| POST | /api/workspaces/:workspaceId/projects/:projectId/tasks | `{title,description?,status?,assigneeUserId?,dueDate?}` | 201 `{data:Task}` | W; cha hoạt động, version mặc định 1 |
| GET | /api/workspaces/:workspaceId/tasks | Query task mục 6 | 200 list Task | R; nhiều project trong workspace, dùng assignee=me cho việc của tôi |
| GET | /api/workspaces/:workspaceId/tasks/:taskId | Không query/body | 200 `{data:Task}` | R, đúng workspace; kể cả lưu trữ |
| PATCH | /api/workspaces/:workspaceId/tasks/:taskId | `{version,title?,description?,status?,assigneeUserId?,dueDate?}` | 200 `{data:Task}` | W; workspace/project/task hoạt động |
| POST | /api/workspaces/:workspaceId/tasks/:taskId/archive | `{version}` | 200 `{data:Task}` | W; workspace/project hoạt động; task chưa archive riêng |
| POST | /api/workspaces/:workspaceId/tasks/:taskId/restore | `{version}` | 200 `{data:Task}` | W; workspace/project hoạt động; task đã archive riêng |

Task PATCH/archive/restore tăng version theo cùng quy tắc project. Không có endpoint DELETE task/project/workspace vĩnh viễn trong MVP. Task chưa archive riêng nhưng effectiveArchived vì cha thì không restore task được; UI phải xử lý cha trước theo quyền.

### Ví dụ cập nhật task

```http
PATCH /api/workspaces/33333333-3333-4333-8333-333333333333/tasks/44444444-4444-4444-8444-444444444444
Content-Type: application/json
X-TeamBoard-Client: web
X-CSRF-Token: <token phiên>
```

```json
{
  "version": 3,
  "status": "in_progress",
  "assigneeUserId": null
}
```

Nếu dữ liệu đang version 3 và quyền/cha hợp lệ: trả 200 DTO version 4, status in_progress, assignee null; các field bỏ qua giữ nguyên. Nếu database version 4: trả 409 VERSION_CONFLICT, không ghi đè. Nếu task thuộc nhóm khác: 404, không trả version/tiêu đề task đó.

## 12. Quy ước frontend sau response

| Kết quả | Xử lý |
|---|---|
| Login/GET session 200 | Đặt user và CSRF RAM; không cache auth bootstrap dài hạn/persist ra ổ đĩa |
| Mutation 200/201 | Dùng DTO server, invalidate list/detail liên quan đúng workspace |
| Leave/delete member/đổi role/chuyển owner | Invalidate membership/workspace và mọi task query trong nhóm có thể bị bỏ assignee; tự leave xóa cache nhóm |
| Logout 204 hoặc phiên đã mất 401 | Xóa auth/cache riêng tư; broadcast cho tab cùng browser |
| 400 validation | Hiện field errors, giữ form |
| 403 CSRF_INVALID | Bootstrap lại nhưng không tự gửi mutation; nếu user thay đổi thì bỏ cache cũ và yêu cầu xem lại form |
| 403 FORBIDDEN / 404 detail | Refetch workspace membership khi phù hợp; mất nhóm thì bỏ cache/đi về workspace list; 404 một task không tự xóa mọi nhóm |
| 409 VERSION_CONFLICT | Giữ form, cho xem/tải phiên bản mới; không tự lấy version mới rồi ghi lại |
| Lỗi mạng/503/500 | Giữ form, thông báo thật; không tự retry mutation nếu chưa xác định kết quả commit |

TanStack Query key tối thiểu có loại dữ liệu, workspaceId/projectId hoặc taskId và mọi filter/page/sort. Query dữ liệu cũ phải cancel/ignore khi đổi nhóm; invalidate không thay backend authorization. Không lưu token vào query key, URL, log hoặc thông báo lỗi.

## 13. Truy vết yêu cầu và kiểm chứng hợp đồng

| Yêu cầu chặng 1 | Nhóm API |
|---|---|
| FR-01–02 | Register/login/session/logout |
| FR-03,12 | Workspace list/create/detail/patch/archive/restore |
| FR-04 | Invitation list/create/revoke/accept |
| FR-05–07 | Members/role/delete, transfer-owner, leave |
| FR-08 | Project list/create/detail/update/archive/restore |
| FR-09–10 | Task list/create/detail/update/archive/restore và version |
| FR-11 | Query/meta/whitelist và frontend cache theo nhóm |

Khi triển khai phải có contract test cho 34 cặp method/path đã liệt kê, gồm đối chứng đúng quyền và nhánh lỗi; schema response không lộ field riêng tư. Không chỉ đếm route để coi test đã đầy đủ. Test browser thật cho cookie/CSRF/CORS, test PostgreSQL thật cho constraint/transaction/cạnh tranh theo TRANSACTION.md.

Cần kiểm: unknown body/query bị từ chối; null và field bỏ qua khác nhau; số query/body đúng kiểu; trang rỗng/limit trần; dueDate không lệch ngày; list effective archive; invite pending quá hạn; admin không thay invitation admin qua create; response sai scope không lộ dữ liệu; CSRF không trong cache/log/query; 204 không JSON body; lỗi hạ tầng không giả 401.

Phần 4 hoàn tất ở mức hợp đồng tài liệu. Chưa có OpenAPI/Zod generated contract hoặc test chạy được. Phần 5 ở [SEED-MIGRATION-KIEM-CHUNG.md](SEED-MIGRATION-KIEM-CHUNG.md) đã có kế hoạch seed, migration, dữ liệu cũ, thứ tự triển khai và ma trận kiểm chứng; chưa thực hiện các bước đó.
