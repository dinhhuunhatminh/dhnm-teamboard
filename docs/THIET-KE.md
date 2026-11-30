# TeamBoard — đặc tả và thiết kế ban đầu

Phiên bản 1.1 — 2026-11-29. Đầu ra chặng 1 của bài 15. Bản 1.1 bổ sung bộ công cụ được người học chốt tại mục 8.5.

Người học đã giao AI hoàn thiện chặng 1 và chọn phương án để tập trung thực hành fullstack. Đây là thiết kế cơ sở do AI chọn trong phạm vi đó, có thể điều chỉnh khi có bằng chứng mới; không có nghĩa người học đã tự xác nhận từng chi tiết. Tài liệu đã hoàn thành; ứng dụng chưa được triển khai hoặc kiểm chứng.

## 1. Mục tiêu và người dùng

TeamBoard giúp nhóm nhỏ biết có việc gì, ai phụ trách và tiến độ ra sao, thay cho thông tin rải rác trong tin nhắn.

- Người tổ chức: tạo nhóm/dự án, giao việc, quản lý thành viên.
- Người thực hiện: xem và cập nhật công việc.
- Người quan sát: xem tiến độ, không thay đổi nội dung.

| Khái niệm | Định nghĩa |
|---|---|
| Tài khoản | Danh tính toàn ứng dụng, có thể tham gia nhiều workspace |
| Workspace | Không gian của nhóm, ranh giới thành viên và quyền truy cập |
| Membership | Quan hệ tài khoản–workspace, kèm vai trò |
| Project | Dự án thuộc đúng một workspace |
| Task | Công việc thuộc đúng một project, tối đa một người phụ trách |
| Invitation | Lời mời email vào workspace, có hạn, nhận một lần |

Workspace có nhiều project; project có nhiều task. Bản đầu mọi thành viên xem được mọi project trong workspace; chưa có project riêng tư. Role theo workspace, không có admin toàn hệ thống.

## 2. Phạm vi bản đầu — MVP

MVP là bản nhỏ nhất dùng được trọn luồng làm việc nhóm, không phải toàn bộ bài 15. Xây từng luồng UI → API → database → test.

| Trong MVP | Chức năng |
|---|---|
| Tài khoản | Đăng ký email/mật khẩu, login, xem mình, logout, khôi phục phiên khi reload |
| Workspace | Tạo, liệt kê nhóm của mình, đổi tên, lưu trữ/khôi phục |
| Thành viên | Mời/nhận/hủy lời mời, xem thành viên, đổi role, rời nhóm, xóa thành viên, chuyển owner |
| Project | Tạo, xem, sửa tên/mô tả, lưu trữ/khôi phục |
| Task | Tạo, xem, sửa, giao người, ngày hạn, trạng thái, lưu trữ/khôi phục |
| Danh sách | Tìm theo tiêu đề, lọc trạng thái/người phụ trách, sắp xếp, phân trang, việc của tôi trong workspace |
| Quyền/lỗi | Backend kiểm quyền, frontend phản ánh quyền; phân biệt validation, mất phiên, mất mạng, xung đột |

Sau MVP: Kanban kéo thả/thứ tự tùy chỉnh, bình luận/Markdown, file, thông báo, realtime, worker/outbox, Redis/cache, tối ưu tải, Google, quên mật khẩu/email thật. Các chặng sau gia cố phần đã bắt đầu trong MVP.

Phân biệt: cache dữ liệu API ở frontend bằng TanStack Query đã thuộc stack MVP và sẽ làm khi nối frontend–backend ở chặng 4. “Redis/cache” để sau ở đây là cache phía server hoặc bộ đếm dùng chung. Chưa chọn Redis, SSE hay WebSocket làm dependency bắt buộc; realtime thiết kế ở chặng 9, cache server cân nhắc theo số đo ở chặng 10. Việc trì hoãn các phần đó không cản hoàn thành chặng 1.

Ngoài phạm vi hiện tại: thanh toán, chat, subtasks, phụ thuộc task, role tùy biến, project riêng tư, hard delete, xóa tài khoản qua UI, admin toàn hệ thống, microservices/Kubernetes. Không cần dịch vụ có phí hoặc VPS public để hoàn thành lab.

## 3. Hành trình và yêu cầu chức năng

### Luồng chính

1. An đăng ký/login, tạo workspace Nhóm Web, trở thành owner.
2. An mời Bình làm member, Chi làm viewer. Lab dùng copy link, chia sẻ ngoài ứng dụng, chưa gửi email thật.
3. Bình/Chi login bằng email khớp rồi nhận lời mời; chưa có tài khoản thì đăng ký trước.
4. An tạo project Website bán sách. An hoặc Bình tạo task Làm màn hình đăng nhập và giao Bình.
5. Bình chuyển Todo → In progress → Done. Chi xem được, không sửa được.
6. An hạ Bình thành viewer: request sửa tiếp theo bị chặn, task đang giao Bình trở thành chưa giao.
7. Bình logout; phiên đó bị hủy ở server.

Luồng phụ: chuyển giữa hai workspace không lộ cache nhóm trước; reload link sâu vẫn mở đúng trang nếu còn quyền.

| Mã | Hành vi phải đạt | Nhánh lỗi chính |
|---|---|---|
| FR-01 | Đăng ký chuẩn hóa email, băm mật khẩu; sau đăng ký tới login | Sai dữ liệu/trùng email; không trả hash |
| FR-02 | Login tạo phiên, reload xác định lại người dùng; logout hủy phiên hiện tại | Sai thông tin dùng lỗi chung; phiên hủy/hết hạn trả 401 |
| FR-03 | Tạo workspace và owner nguyên tử; chỉ liệt kê nhóm mình tham gia | Không nhận role/ownerId tự gán từ client |
| FR-04 | Mời đúng role, nhận bằng tài khoản đúng email, consume một lần | Hết hạn/hủy/đã dùng/sai email/người mời mất quyền |
| FR-05 | Đổi role/xóa thành viên theo ma trận, quyền mới áp dụng request sau | Tự nâng quyền, tác động owner/admin ngoài quyền |
| FR-06 | Chuyển owner cho thành viên cùng nhóm; owner cũ thành admin | Cạnh tranh không tạo 0 hoặc 2 owner |
| FR-07 | Rời/bị xóa thì mất truy cập, bỏ assignee trong cùng nhóm | Owner phải chuyển sở hữu trước khi rời |
| FR-08 | Quản lý project theo quyền và trạng thái workspace | Truy cập chéo nhóm, ghi project lưu trữ |
| FR-09 | Quản lý task; assignee là người đủ điều kiện cùng nhóm | Title sai, assignee ngoài nhóm/viewer, project không hợp lệ |
| FR-10 | Đổi trạng thái/sửa task với version, UI dùng kết quả server | Version cũ trả 409; giữ form, cho tải bản mới |
| FR-11 | Tìm/lọc/sắp xếp/phân trang ổn định, giữ bộ lọc qua URL | Query sai, response cũ đè response mới, cache chéo nhóm |
| FR-12 | Lưu trữ/khôi phục đúng quyền; trạng thái cha chặn ghi con | Không mời/nhận/đổi thành viên trong workspace lưu trữ |

## 4. Quy tắc nghiệp vụ

### 4.1. Dữ liệu

- Tên workspace/project trim, 1–100 ký tự. Cho phép trùng tên, phân biệt bằng id.
- Mô tả project văn bản thuần tối đa 2.000 ký tự.
- Task: title trim 1–120; description văn bản thuần tối đa 5.000; status chỉ `todo`, `in_progress`, `done`, mặc định `todo`.
- Task tối đa một assignee hoặc chưa giao. Assignee phải là owner/admin/member hiện tại của workspace.
- Due date là ngày lịch `YYYY-MM-DD`, không có giờ. Quá hạn khi ngày hiện tại theo Asia/Ho_Chi_Minh lớn hơn hạn và task chưa Done; không tự đổi status. Cho phép đặt ngày quá khứ.
- Timestamp kỹ thuật lưu UTC, hiển thị theo múi giờ trình duyệt. Không đổi ngày hạn qua UTC làm lệch ngày.
- Email trim/chữ thường, tối đa 254 ký tự; mật khẩu 8–128, không trim; scrypt bất đồng bộ có salt.
- Zod kiểm dữ liệu backend, frontend kiểm để hỗ trợ nhập; database vẫn có FK/unique/check phù hợp.
- Server xác minh creator, role và workspace thực sự của project/task. workspaceId client gửi không phải bằng chứng quyền.

### 4.2. Thành viên, owner và lời mời

- Mỗi cặp user/workspace có một membership, mỗi workspace đúng một owner.
- Admin chỉ mời/quản lý member/viewer. Owner bổ nhiệm/hạ admin và chuyển sở hữu.
- Lời mời gắn workspace/email/role, hạn 7 ngày. Token ngẫu nhiên; database chỉ lưu hash; không log token hoặc link đầy đủ.
- Người nhận phải login bằng email khớp. Lab chưa xác minh sở hữu email: dùng tài khoản giả; trước khi public phải thiết kế email verification. Đăng ký một chuỗi email không chứng minh sở hữu hộp thư.
- Mỗi workspace/email tối đa một lời mời pending. Mời lại thay lời mời pending cũ; token cũ mất hiệu lực. Dùng transaction/constraint chống cạnh tranh.
- Đã là thành viên thì không tạo membership mới hoặc đổi role qua lời mời; hiển thị đã tham gia.
- Nhận lời mời kiểm lại người mời còn quyền cấp role đó, workspace hoạt động, token hợp lệ. Consume + tạo membership cùng transaction.
- Owner chuyển sở hữu trước khi rời. Chuyển cho thành viên còn hoạt động cùng nhóm; owner cũ thành admin.
- Xóa thành viên hoặc hạ thành viewer: bỏ assignee trên task của người đó trong workspace cùng transaction. Giữ creator/dấu vết tác giả.
- Đổi role, chuyển owner và rời nhóm cần khóa/cập nhật có điều kiện; không chỉ kiểm ở UI. Chặng 2 phải xử lý cạnh tranh giữa gỡ membership và tạo/giao task.

### 4.3. Nội dung, lưu trữ và xung đột

- Không chuyển project/task sang workspace khác, chưa chuyển task giữa project trong MVP.
- Member cùng quản lý mọi task của nhóm, không chỉ việc mình tạo. Chỉ owner/admin quản lý project.
- Lưu trữ thay xóa vĩnh viễn; task Done vẫn hiện tới khi lưu trữ.
- Danh sách mặc định loại dữ liệu lưu trữ; có bộ lọc xem lưu trữ. Thành viên còn quyền đọc được chi tiết qua link.
- Lưu trữ cha không cập nhật cờ riêng từng con, nhưng chặn ghi xuống con. Khôi phục cha không khôi phục con đã lưu trữ riêng trước đó.
- Owner khôi phục workspace; owner/admin khôi phục project; writer khôi phục task khi cha đang hoạt động.
- Workspace lưu trữ: chỉ đọc, rời nhóm theo quy tắc owner và khôi phục workspace; không mời/nhận lời mời/đổi thành viên. Project lưu trữ không cho tạo/sửa/khôi phục task.
- Project/task có version cho sửa/lưu trữ/khôi phục. Ghi với version cũ trả 409, không âm thầm ghi đè. Làm từ luồng sửa đầu tiên; chặng 7 mở rộng Kanban/thứ tự.
- Mọi chuyển đổi giữa ba status đều được phép; chưa có bước duyệt Done.

### 4.4. Quyền và lỗi

- Chưa login: 401. Ngoài workspace hoặc ghép sai workspace/đối tượng: 404.
- Thành viên làm ngoài quyền: 403; dữ liệu sai: 400; xung đột version/membership/quy tắc owner: 409; rate limit: 429.
- Không gửi SQL, stack trace hoặc đường dẫn nội bộ cho client. Chặng 2 chuẩn hóa error code/response.
- Backend đọc membership/role hiện tại mỗi request. Request đã qua kiểm quyền có thể đang hoàn tất khi bị thu quyền; thao tác nhạy cảm kiểm lại trong transaction.
- Frontend gặp 401 xóa dữ liệu phiên/cache và về login; 403/404 do mất quyền bỏ cache liên quan, quay về nơi hợp lệ. Lỗi mạng không tự coi là logout.

## 5. Ma trận quyền

Áp dụng workspace/project đang hoạt động trừ hàng có ghi chú. Writer = owner/admin/member.

| Thao tác | Owner | Admin | Member | Viewer |
|---|:---:|:---:|:---:|:---:|
| Xem project/task/thành viên | Có | Có | Có | Có |
| Tạo/sửa/lưu trữ/khôi phục task | Có | Có | Có | Không |
| Giao task cho người đủ điều kiện | Có | Có | Có | Không |
| Tạo/sửa/lưu trữ/khôi phục project | Có | Có | Không | Không |
| Đổi tên workspace | Có | Có | Không | Không |
| Mời member/viewer, hủy lời mời đó | Có | Có | Không | Không |
| Mời/bổ nhiệm admin, hủy lời mời admin | Có | Không | Không | Không |
| Đổi role/xóa member/viewer | Có | Có | Không | Không |
| Hạ quyền/xóa admin | Có | Không | Không | Không |
| Chuyển owner | Có | Không | Không | Không |
| Lưu trữ/khôi phục workspace | Có | Không | Không | Không |
| Tự rời nhóm | Sau chuyển owner | Có | Có | Có |

Ai đã login đều được tạo workspace; người được mời nhận lời mời hợp lệ của mình. Không có API tự gán owner/admin. Quyền ẩn nút không thay thế kiểm quyền backend.

## 6. Màn hình và điều hướng

Các URL là đường dẫn frontend dự kiến, chưa phải endpoint API.

| Màn hình / URL | Nội dung và hành động |
|---|---|
| `/login`, `/register` | Form, validation, lỗi backend, đang gửi; sau login trở lại return path nội bộ hợp lệ |
| `/workspaces` | Nhóm của mình, nhóm lưu trữ, tạo nhóm; empty hướng dẫn tạo/nhận lời mời |
| `/w/:workspaceId` | Danh sách project, chuyển nhóm, tạo theo quyền, lối vào thành viên/việc của tôi |
| `/w/:workspaceId/projects/:projectId` | Task list, tìm/lọc/sắp xếp/phân trang qua URL, tạo/xem task; nhãn lưu trữ |
| `/w/:workspaceId/tasks/:taskId` | Chi tiết/form, assignee, due date, status, lưu trữ/khôi phục theo quyền |
| `/w/:workspaceId/my-tasks` | Task của mình trong workspace, dùng chung bộ lọc |
| `/w/:workspaceId/members` | Thành viên/role, lời mời theo quyền, mời/đổi role/xóa/rời/chuyển owner |
| `/w/:workspaceId/settings` | Đổi tên, lưu trữ/khôi phục workspace |
| `/invitations/accept` | Nhận token từ fragment, yêu cầu login/email khớp; lỗi hết hạn/hủy/đã dùng |
| Trang 404/không truy cập được | Thông báo gọn và lối về workspace, không lộ đối tượng nhóm khác |

Link mời dùng fragment để token không đi trong HTTP request URL tới proxy. Frontend không log hoặc cất localStorage; có thể giữ tạm sessionStorage trong lúc đi qua login, xóa sau xử lý/hủy. Đây là token mời, không phải token đăng nhập. Không có endpoint công khai lộ dữ liệu workspace trước xác minh.

Mọi màn hình dữ liệu có loading, empty, error, success; retry khi phù hợp. Form giữ nội dung khi lỗi mạng/409, ngăn gửi lặp trong lúc chờ, lỗi gần field. Mutation đợi server rồi cập nhật/invalidate cache đúng workspace; chưa optimistic update. Mobile dùng danh sách; label/focus rõ, luồng chính đi bằng bàn phím. Dialog xác nhận khi lưu trữ, xóa thành viên, chuyển owner.

## 7. Yêu cầu phi chức năng và giả định lab

Các số là mục tiêu để đo sau này, chưa phải kết quả/cam kết đã đạt.

| Mã | Mục tiêu | Cách kiểm chứng dự kiến |
|---|---|---|
| NFR-01 | 20 tài khoản, 5 workspace, tối đa 20 thành viên/nhóm, 10 project/nhóm, 1.000 task/project; 10 người hoạt động đồng thời | Seed đúng quy mô; đây là kịch bản test, chưa phải quota cứng |
| NFR-02 | API task đọc/ghi p95 ≤ 500 ms với 10 người đồng thời qua LAN sau warm-up, không tính login/scrypt | Ghi cấu hình máy, dữ liệu, query/cỡ trang và số request ở chặng 10 |
| NFR-03 | Danh sách dùng được ≤ 2 giây qua LAN sau login; mặc định 20 task/trang, tối đa 100 | Đo trình duyệt Windows → Kali, ghi cold/warm |
| NFR-04 | Không đọc/ghi chéo nhóm, đầu vào giới hạn, bí mật không vào log | Test ít nhất hai nhóm và ba tài khoản/quyền khác nhau |
| NFR-05 | Viewport 360px và 1280px dùng được, keyboard/label/focus rõ | Kiểm tra UI thực tế khi có frontend |
| NFR-06 | Lab một máy, cho phép ngừng deploy; mục tiêu cập nhật thường trong 5 phút; chưa SLA public | Smoke test, ghi thời gian; không gọi là zero downtime |
| NFR-07 | RPO lab 24 giờ (dữ liệu có thể mất tối đa), RTO lab 60 phút (thời gian phục hồi mục tiêu); backup trước migrate/deploy và hàng ngày khi vận hành | Restore vào database riêng, kiểm dữ liệu và luồng login/task |
| NFR-08 | Giữ 7 backup ngày, một bản ngoài máy ảo; log 10 MB × 3 file/service | Xác minh retention/restore ở chặng vận hành; hiện chưa có backup |
| NFR-09 | Log request id, method, path bỏ query, status, duration; không body/cookie/token | Request lỗi mẫu, kiểm log và lỗi client |
| NFR-10 | Liveness kiểm tiến trình, readiness kiểm DB có timeout; fail fast khi config/schema thiếu | Thử dừng DB/API và thiếu cấu hình khi triển khai |

Chưa upload trong MVP. Chặng 8 bắt đầu với ngân sách dự kiến 10 MB/file, PNG/JPEG/PDF; kiểm nội dung, quota và phục vụ an toàn phải thiết kế trước khi mở tính năng.

## 8. Kiến trúc tổng thể

### 8.1. Triển khai

```mermaid
flowchart LR
  B[Trình duyệt React] -->|HTTPS / và /api| P[Reverse proxy Caddy]
  P -->|Frontend đã build| F[HTML / JS / CSS]
  P -->|/api qua HTTP nội bộ| A[Node / Express]
  A -->|Pool và SQL| D[(PostgreSQL)]
```

- Lab dùng Kali/VMware; Windows phát triển và kiểm thử trình duyệt.
- Caddy phục vụ frontend và chuyển `/api` vào Express, giữ nguyên tiền tố. SPA fallback chỉ frontend; API 404 không trả HTML.
- Chỉ proxy mở cổng web; API/DB ở mạng nội bộ. TRUST_PROXY=1 khi đúng một proxy và không có đường truy cập trực tiếp ngoài ý muốn.
- Dev frontend/backend hai cổng, ưu tiên dev server proxy `/api`. Khi học khác origin cấu hình CORS chính xác.
- Asset build có hash được cache; HTML không cache dài, API riêng tư no-store. Liveness khác readiness.

### 8.2. Module và cấu trúc dự kiến

```text
teamboard/
  apps/
    web/                     React chia theo tính năng
    api/src/modules/
      auth/
      workspaces/
      memberships/           Thành viên và lời mời
      projects/
      tasks/
  packages/contracts/        Schema/kiểu API dùng chung khi cần
  deploy/
  docs/
```

Chưa tạo code. Khi khởi tạo dùng npm workspaces, một lockfile. Trước git init kiểm tra repo cha, không tự tạo nested repo; không có repo cha thì dùng repo TeamBoard riêng.

- Một backend chia module: route/controller dịch HTTP, service chứa nghiệp vụ/transaction, repository truy vấn theo workspace, schema kiểm dữ liệu.
- Auth quản lý tài khoản/phiên; workspaces quản lý nhóm/chủ sở hữu; memberships quản lý role/lời mời; projects/tasks quản lý công việc.
- PostgreSQL là database duy nhất, Drizzle và migration SQL được review. Không duy trì hai schema SQLite/Postgres.
- Frontend React/TypeScript/Tailwind; bộ công cụ build/router/cache/form/test đã chốt tại mục 8.5. Phiên bản cụ thể kiểm tra tương thích khi khởi tạo.
- Contracts dùng chung không đưa DB, hash, config hoặc bí mật backend vào frontend.

### 8.3. Thiết kế phiên trình duyệt

Chọn phiên opaque lưu PostgreSQL, thay vì mặc định dùng JWT/refresh của Notes API. Mỗi request vẫn tra phiên nên cookie session phù hợp website này.

- Login tạo token ngẫu nhiên; DB lưu hash/user/hạn tuyệt đối 7 ngày; MVP chưa sliding expiration/remember me.
- Cookie HttpOnly, Secure khi HTTPS, SameSite=Lax, Path=/, không Domain. Dev HTTP localhost cho Secure=false qua config riêng; production không cho.
- Reload gọi API phiên/me; hết hạn trả 401. Logout xóa phiên server và cookie, chỉ phiên thiết bị hiện tại.
- Mutation kiểm Origin frontend trong allowlist và CSRF token gắn phiên qua header. API đọc phiên cấp token để frontend giữ RAM. SameSite là lớp bổ sung.
- Login/register chưa có phiên: kiểm Origin, JSON và custom header theo allowlist; không đòi CSRF token phiên. Browser mutation thiếu/sai Origin bị từ chối.
- Test khác origin bật credentials với origin cụ thể, không wildcard; kiểm cả preflight và POST thật. Không giữ token đăng nhập trong localStorage.
- Rate limit khởi điểm 120 request/phút/IP chung, 10/phút/IP login/register. MVP một API có thể đếm RAM; trước scale cần limiter chung và chính sách theo tài khoản.

Auth/CSRF cơ bản đi cùng luồng cookie đầu tiên. Chặng 5 gia cố và thực hành nhiều tab, hết phiên, XSS/CSRF; không để trống bảo vệ tới chặng đó.

### 8.4. Luồng sửa task

1. React gửi mutation `/api/...` với cookie, CSRF header, dữ liệu và version.
2. Middleware giới hạn request, đọc JSON, kiểm phiên/Origin/CSRF; Zod kiểm schema.
3. Service kiểm membership/role hiện tại, trạng thái cha và assignee.
4. Repository ghi đúng workspace/version; stale trả 409.
5. UI dùng dữ liệu server, cập nhật cache đúng nhóm; lỗi giữ form và hiển thị cách xử lý.

Nhận lời mời, chuyển owner, gỡ membership/bỏ assignee phải transaction cùng kết nối. Constraint/khóa/cập nhật có điều kiện bảo vệ cạnh tranh, không chỉ SELECT rồi tin dữ liệu cũ.

### 8.5. Technology stack đã chốt

Người học đã chấp nhận bộ công cụ sau trong cuộc trao đổi ngày 2026-11-29. Đây là quyết định lựa chọn công cụ; chưa cài dependency hoặc xác minh tích hợp thực tế. Đến phần nào sẽ giải thích và thực hành phần đó, không yêu cầu học thuộc trước toàn bộ thư viện.

| Phần | Công cụ | Vai trò / lý do chọn |
|---|---|---|
| Frontend | React + TypeScript | Giao diện theo component và kiểm tra kiểu khi phát triển |
| CSS | Tailwind CSS | Styling và responsive theo nền tảng người học đã có |
| Component UI | shadcn/ui | Người học bổ sung ngày 2026-11-30; thêm mã component vào apps/web/src/components/ui để tùy chỉnh trong dự án; khởi đầu new-york, Radix và màu neutral |
| Frontend dev/build | Vite, template React + TypeScript | Dev server và tạo frontend build để proxy phục vụ |
| Điều hướng | React Router, Declarative mode | BrowserRouter/Routes/Route cho URL và màn hình; dữ liệu API do TanStack Query quản lý |
| Dữ liệu API/cache | TanStack Query | Query/mutation, loading/error, cache và invalidation sau thay đổi |
| HTTP client | fetch qua wrapper dùng chung | Cookie, CSRF header, timeout/hủy request, chuẩn hóa lỗi HTTP; không cần thêm Axios ban đầu |
| Form | React Hook Form | Giá trị field, lỗi, trạng thái gửi, hỗ trợ giữ nội dung khi backend từ chối |
| Validation | Zod + @hookform/resolvers | zodResolver nối schema với form; backend vẫn validate độc lập |
| Backend | Node.js + Express + TypeScript | API và module nghiệp vụ |
| Backend dev/build | tsx / tsc | Chạy TypeScript khi dev / biên dịch JavaScript khi build |
| Database | PostgreSQL | Dữ liệu dùng chung, ràng buộc và transaction |
| Truy vấn/migration | Drizzle ORM + Drizzle Kit; pg | ORM, sinh migration để review SQL và kết nối PostgreSQL |
| Unit/integration test | Vitest | Test logic, nghiệp vụ, repository và HTTP API; backend chạy môi trường Node |
| Component test | React Testing Library + user-event + jsdom, chạy bằng Vitest | Test nhập liệu/click/hiển thị lỗi theo hành vi người dùng |
| E2E test | Playwright | Test browser thật xuyên frontend → backend → database |
| Workspace | npm workspaces | Quản lý apps/web, apps/api và packages/contracts với một lockfile |
| Proxy/đóng gói | Caddy + Docker + Docker Compose | Frontend/API cùng origin, HTTPS và stack triển khai Kali |

Quy ước triển khai đi kèm:

- React Router làm điều hướng; không dùng thêm cơ chế loader để quản lý trùng cùng dữ liệu đã giao TanStack Query ở MVP.
- Query key có workspaceId và tham số danh sách liên quan. Logout/đổi tài khoản phải xóa cache riêng tư. React state giữ trạng thái UI cục bộ; chưa cần Redux.
- fetch wrapper phải kiểm response.ok vì HTTP 4xx/5xx không tự làm fetch ném lỗi. Không retry mutation tùy ý; 401/403/validation cần xử lý theo loại lỗi.
- React Hook Form/Zod chỉ hỗ trợ nhập liệu frontend; lỗi quyền, xung đột và nghiệp vụ do backend quyết định. Contracts dùng chung chỉ chứa dữ liệu công khai, không phụ thuộc code server.
- Frontend và backend có lệnh typecheck riêng bằng tsc --noEmit; chạy dev/build không thay thế bước kiểm tra kiểu này.
- Integration backend dùng PostgreSQL test riêng và HTTP app thật khi phù hợp; component test dùng jsdom không thay thế kiểm tra cookie/CORS/CSRF trong trình duyệt thật bằng Playwright.
- Thêm test cùng tính năng, không đợi chặng 11. Chặng 11 tổng hợp/gia cố test toàn luồng và gỡ lỗi.
- Chốt phiên bản tương thích lúc khởi tạo, lưu package.json và package-lock.json; không mặc định lấy mọi bản latest không kiểm tra.

Nguồn chính thức đã đối chiếu khi chọn: [Vite](https://vite.dev/guide/), [React Router](https://reactrouter.com/start/declarative/installation), [TanStack Query](https://tanstack.com/query/latest/docs/framework/react/overview), [React Hook Form resolvers](https://react-hook-form.com/integrations/resolvers), [Vitest](https://vitest.dev/guide/), [React Testing Library](https://testing-library.com/docs/react-testing-library/intro/), [Playwright](https://playwright.dev/docs/intro).

## 9. Quyết định và đánh đổi

| Mã | Lựa chọn cơ sở | Lý do / đánh đổi |
|---|---|---|
| D-01 | TeamBoard riêng, giữ Notes API | Học sản phẩm mới, tái sử dụng chọn lọc |
| D-02 | Một backend module, một PostgreSQL | Dễ lần request/transaction, chưa cần vận hành nhiều service |
| D-03 | Quyền cấp workspace, project chung thành viên | Đơn giản; chưa hỗ trợ project kín trong nhóm |
| D-04 | Member sửa mọi task | Cộng tác; version tránh ghi đè, lịch sử hoạt động thêm sau |
| D-05 | Lưu trữ thay hard delete | Dễ phục hồi; phải xử lý bộ lọc/trạng thái cha nhất quán |
| D-06 | Cookie session database | Thu hồi/reload rõ; mỗi request tra DB, phải bảo vệ CSRF |
| D-07 | Copy link mời lab, tài khoản giả | Không cần dịch vụ ngoài; email ownership chưa xác minh |
| D-08 | UI đợi server, cập nhật có version | Dễ kiểm chứng lỗi; optimistic/drag-drop sau |
| D-09 | Offset pagination, id phá hòa, lọc ở DB | Đủ lab; cursor/FTS sau số đo |
| D-10 | Caddy cùng origin khi deploy | Đơn giản cookie/CORS; dev khác origin cần cấu hình/test |

Chỉ cân nhắc Redis khi cần limiter chung hoặc cache có số đo; worker khi email/file chậm/cần retry; SSE/WebSocket khi polling không đủ; tách service khi cần deploy/scale độc lập và lợi ích lớn hơn độ phức tạp.

## 10. Tái sử dụng Notes API

| Phần | Cách dùng |
|---|---|
| Phân tầng, Zod, xử lý lỗi async | Giữ nguyên nguyên tắc, viết theo module/contract mới và phiên bản Express chọn khi khởi tạo |
| Scrypt, token ngẫu nhiên/hash | Tái sử dụng sau review/test; cookie session thay cặp JWT/refresh |
| Config/log/header/limiter/shutdown | Chọn lọc, gia cố; CSP frontend khác JSON; timeout shutdown bao cả cleanup |
| Pool/Postgres/Drizzle/migration | Tái sử dụng cách làm, schema/migration TeamBoard mới |
| Test quyền/isolation/transaction | Dùng phương pháp, database test TeamBoard riêng |
| Docker/Compose/Caddy/CI/GHCR | Tham khảo cấu trúc; image, project, volume, secret, backup, workflow riêng |
| Notes/SQLite/legacy migration/auth Google | Không copy mặc định, không dùng dữ liệu Notes API làm TeamBoard |

Không sửa Notes API trong chặng này. Không copy .env/mailbox/chứng chỉ/database/secret cũ. Copy mã cụ thể khi dựng phần tương ứng.

## 11. Kịch bản nghiệm thu sản phẩm

Đây là tiêu chí cho test sau này, chưa phải test đã chạy.

| Mã | Cần chứng minh | Yêu cầu |
|---|---|---|
| AC-01 | Register/login/reload/logout; phiên cũ bị từ chối sau logout | FR-01,02 |
| AC-02 | Tạo nhóm có owner; người ngoài không thấy nhóm | FR-03 |
| AC-03 | Nhận mời một lần; cạnh tranh chỉ một membership | FR-04 |
| AC-04 | Sai email/hết hạn/hủy/người mời mất quyền bị chặn; token không vào log | FR-04 |
| AC-05 | Admin không tự cấp quyền; chuyển owner không tạo 0/2 owner | FR-05,06 |
| AC-06 | Viewer không ghi; member quản lý task nhưng không project | FR-05,08,09 |
| AC-07 | ID nhóm khác hoặc ghép sai workspace đều không truy cập | FR-08,09; NFR-04 |
| AC-08 | Assignee ngoài nhóm/viewer bị chặn; rời/hạ quyền bỏ assignee nguyên tử | FR-07,09 |
| AC-09 | Sửa cùng version một thành công/một 409; UI giữ form | FR-10 |
| AC-10 | Archive/restore đúng trạng thái cha, con archive riêng không tự hồi sinh | FR-08,12 |
| AC-11 | Search không hiện response cũ, đổi nhóm không lộ cache, reload link sâu đúng | FR-11 |
| AC-12 | CSRF mẫu bị chặn, HTML hiển thị như text, lỗi không lộ nội bộ | NFR-04,09 |
| AC-13 | Luồng chính dùng được trên 360px/1280px và bàn phím; đủ trạng thái UI | NFR-05 |
| AC-14 | Có số đo tải/response, deploy và restore riêng; ghi giới hạn nếu không đạt | NFR-01,02,03,06,07,08,10 |

## 12. Nghiệm thu chặng 1 và ranh giới tiếp theo

Chặng 1 đã có mục tiêu/phạm vi (1–2), luồng (3), nghiệp vụ (4), quyền (5), màn hình (6), mục tiêu đo được (7), kiến trúc/module/auth (8), lựa chọn/đánh đổi (9), tái sử dụng (10), nghiệm thu (11).

Chặng 2 biến chúng thành ERD, constraint/index, transaction/khóa owner và membership, version, session/CSRF, lời mời, hợp đồng API/lỗi, seed và migration. Đặc biệt kiểm cạnh tranh gỡ membership với tạo/giao task.

Không có điểm thiếu ngăn bắt đầu chặng 2. Bộ công cụ đã chốt tại mục 8.5; phiên bản cụ thể kiểm tra khi khởi tạo. Repository riêng đã được người học tạo và push tài liệu lên GitHub (xem TIEN-DO.md). Cố ý để sau: upload/realtime/email thật, số đo tải và xác minh email trước public. Thay đổi thiết kế phải cập nhật FR/D/AC liên quan và tiến độ.
