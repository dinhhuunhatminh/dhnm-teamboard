# Phần 3 — transaction, xử lý đồng thời và phiên trình duyệt

Trạng thái: thiết kế v0.1. Đọc sau [DU-LIEU.md](DU-LIEU.md), dựa trên [THIET-KE.md](THIET-KE.md). Chưa có code, database hoặc test chạy thật. Đây là quy tắc để triển khai và review, không phải SQL script có thể chạy nguyên file.

## 1. Cách đọc phần này

Với mỗi luồng, hỏi: điều gì phải luôn đúng, có những bước nào, request khác chen vào đâu, lỗi giữa chừng có để lại dữ liệu sai không?

Ví dụ: giao task cho Bình. Đọc membership thấy Bình là member chưa đủ. Nếu request khác xóa Bình trước khi task ghi xong, kiểm tra ban đầu đã cũ. Cần bảo vệ khoảng từ kiểm tra tới ghi, và mọi đường thay membership phải tham gia cùng quy tắc.

Ba công cụ có nhiệm vụ khác nhau:

| Công cụ | Bảo vệ gì? | Không tự giải quyết gì? |
|---|---|---|
| Constraint | FK, uniqueness, giá trị hợp lệ ngay khi ghi | Quyền hiện tại, trạng thái cha, mọi nghiệp vụ nhiều bước |
| Transaction | Các thay đổi cùng commit hoặc cùng rollback | BEGIN đơn thuần không ngăn mọi race condition |
| Khóa/cập nhật có điều kiện | Phối hợp request cạnh tranh hoặc phát hiện dữ liệu cũ | Không sửa được luồng kiểm sai nghiệp vụ |

COMMIT là mốc database chấp nhận thay đổi, không phải mốc trình duyệt chắc chắn nhận response. Mất mạng sau commit không có nghĩa thao tác chưa xảy ra.

## 2. Quy tắc transaction chung của TeamBoard

### 2.1. Kết nối và isolation

- Dùng PostgreSQL READ COMMITTED và transaction trên một connection được mượn từ pool; mọi repository tham gia phải nhận cùng transaction/client. Không BEGIN trên connection A rồi gọi pool.query cho bước tiếp theo có thể chạy ở B.
- Mỗi service điều phối một transaction nghiệp vụ; repository không tự COMMIT giữa luồng. Lỗi rollback, finally trả connection; connection hỏng không được đưa lại pool như còn khỏe.
- Validate cấu trúc bằng Zod và hash mật khẩu trước khi giữ khóa; không gọi mạng, gửi email, chờ người dùng hoặc build response nặng khi giữ transaction.
- READ COMMITTED cho mỗi câu lệnh thấy snapshot riêng; sau khi chờ khóa phải đọc lại quyền/điều kiện trong transaction, không tái sử dụng object từ middleware làm nguồn quyền cuối cùng.
- Chọn ngân sách ban đầu SET LOCAL lock_timeout='3s', statement_timeout='5s'. Đây là giá trị cần kiểm chứng trong lab, không phải cam kết đã đạt; không giữ transaction vô hạn.

### 2.2. Khóa chung theo workspace ở MVP

Mọi mutation vào workspace đã tồn tại đều khóa dòng workspace trước khi đọc quyền nghiệp vụ:

```sql
BEGIN;
SELECT id, archived_at FROM workspaces WHERE id = $1 FOR UPDATE;
-- Đọc lại membership, đối tượng và điều kiện nghiệp vụ bằng cùng connection.
-- Thực hiện thay đổi với scope/version phù hợp.
COMMIT;
```

Áp dụng cả tạo/sửa/lưu trữ/khôi phục project/task, đổi role, rời/xóa member, chuyển owner, tạo/hủy/nhận lời mời, đổi tên/lưu trữ workspace. Tạo workspace mới là ngoại lệ: tạo dòng cha và owner cùng transaction.

Đây là khóa một dòng workspace, không phải khóa toàn bảng hoặc chặn mọi SELECT. Các mutation cùng nhóm chạy lần lượt; nhóm khác có dòng khóa khác. GET thông thường vẫn đọc được dữ liệu đã commit. SQL trực tiếp không theo quy ước vẫn có thể phá các bất biến do ứng dụng bảo vệ.

Thứ tự chung: workspace → membership cần kiểm/đổi → project → task hoặc invitation. Nếu cần khóa nhiều dòng cùng loại, lấy theo id/cặp khóa tăng dần; một request MVP chỉ tác động một workspace. Không có đường ghi khóa task trước rồi mới khóa workspace. Session/logout không giữ workspace và không chờ khóa workspace khi đang khóa session.

Đánh đổi: cách này dễ chứng minh đúng, nhưng hai người sửa hai task khác nhau trong cùng nhóm vẫn phải chờ nhau trong thời gian transaction ngắn. Chấp nhận ở quy mô MVP; chặng hiệu năng đo rồi mới cân nhắc khóa tinh hơn. Dù đã tuần tự hóa ghi, version vẫn cần để phát hiện form cũ từ nhiều phút trước.

GET riêng tư phải có membership/scope trong truy vấn đọc dữ liệu, hoặc kiểm và đọc trong cùng statement khi phù hợp; không dựa hoàn toàn vào quyền cache. Với list có COUNT riêng có thể lệch nhẹ tổng/items khi dữ liệu thay đổi giữa hai statement; API sẽ công bố tính chất này, không hứa snapshot pagination xuyên nhiều request.

### 2.3. Lỗi và retry

- Validation, 403/404 và version conflict không được tự retry với dữ liệu sửa đổi ngầm.
- Deadlock (40P01) hoặc serialization failure (40001): chỉ retry toàn transaction đã rollback, tối đa một lần với khoảng đợi ngắn ngẫu nhiên, và chỉ khi chưa có side effect bên ngoài. Sau retry vẫn kiểm lại quyền và version.
- Lock timeout/query timeout: rollback; trả lỗi tạm thời có thể thử lại (dự kiến 503, error code chốt ở API). Không tiếp tục dùng transaction đã lỗi.
- Mất kết nối khi COMMIT có thể có kết quả chưa xác định: không tự chạy lại POST tạo dữ liệu. Frontend báo chưa xác định, tải lại danh sách/chi tiết trước; idempotency cho tạo trùng là phần mở rộng chặng 7.
- Mọi side effect tương lai (email/thông báo) chỉ thiết kế sau commit hoặc outbox, không gửi email rồi mới phát hiện rollback.

## 3. Tạo workspace và chuyển owner

### Tạo workspace

1. Xác thực phiên, kiểm Origin/CSRF và dữ liệu tên.
2. BEGIN; kiểm lại phiên còn hợp lệ; INSERT workspace, INSERT membership role owner cho user từ phiên.
3. Kiểm kết quả rồi COMMIT, mới trả thành công.

Lỗi tạo membership thì không để lại nhóm trống. Trước tạo nhóm không có dòng workspace để khóa; dòng mới chưa commit không được coi là nhóm hoàn tất.

### Chuyển owner

1. BEGIN → khóa workspace → đọc lại actor/target memberships.
2. Kiểm actor đang owner, nhóm hoạt động, target cùng nhóm và khác actor; viewer cũng có thể nhận sở hữu vì đây là hành động nâng quyền rõ ràng do owner thực hiện.
3. Hạ owner cũ xuống admin, nâng target thành owner; kiểm đúng một owner; COMMIT.

Partial unique chặn hai owner; transaction giữ không commit trạng thái không owner. Quy tắc tối thiểu một owner vẫn dựa luồng ứng dụng, chưa có constraint trigger chống SQL thủ công.

Race: An đồng thời gửi chuyển cho Bình và Chi. Request đầu giữ khóa và chuyển thành công; request sau lấy khóa phải đọc lại thấy An không còn owner, trả 403. Không tiếp tục vì middleware từng thấy An là owner.

## 4. Giao task và thay đổi thành viên

### Tạo/sửa/giao task

1. BEGIN → khóa workspace → kiểm lại actor còn writer và nhóm hoạt động.
2. Tìm project bằng id + workspace, kiểm project hoạt động. Task update cũng phải thuộc đúng project/nhóm; không tin projectId/taskId gửi lên là đúng quan hệ.
3. Nếu assignee có giá trị, đọc membership cùng nhóm và role owner/admin/member; NULL là chưa giao. Khi sửa, cả assignee được giữ nguyên cũng phải hợp lệ theo trạng thái hiện tại.
4. INSERT hoặc UPDATE có scope/version; COMMIT.

### Rời nhóm/xóa thành viên/hạ role thành viewer

1. BEGIN → khóa workspace → kiểm actor/target và ma trận quyền hiện tại.
2. Workspace lưu trữ chỉ cho non-owner tự rời; không cho quản trị đổi/xóa người khác. Owner không được rời/hạ qua đường này.
3. UPDATE mọi task có workspace/assignee target: assignee=NULL, version=version+1, updated_at=clock_timestamp(); gồm cả task và project lưu trữ.
4. DELETE membership hoặc UPDATE role thành viewer; COMMIT. Giữ created_by của project/task.

Nếu xóa membership lỗi, rollback cả bỏ assignee. RESTRICT FK là chốt khi code quên dọn assignee. Thay member thành admin không cần bỏ assignee; viewer thành member không tự nhận lại các task trước đó.

Hai thứ tự cạnh tranh đều có kết quả hợp lệ:

| Bên lấy khóa trước | Bên chạy sau | Trạng thái cuối |
|---|---|---|
| Giao task cho Bình | Xóa Bình | Task được bỏ assignee, Bình mất membership |
| Xóa Bình | Giao task cho Bình | Request giao bị từ chối, task không giao Bình |

Khóa workspace phải có ở cả hai đường. Chỉ bọc transaction ở đường xóa còn đường giao đọc/ghi ngoài quy ước là chưa đủ.

## 5. Sửa cùng dữ liệu và lưu trữ cha

### Version chống form cũ

UPDATE minh họa sau khi đã kiểm quyền/cha:

```sql
UPDATE tasks
SET title = $1, version = version + 1, updated_at = clock_timestamp()
WHERE id = $2 AND workspace_id = $3 AND version = $4
RETURNING *;
```

Không gán version client gửi làm version mới. Kiểm kết quả: 0 dòng không tự có nghĩa là 409; phải phân biệt đối tượng không thuộc scope/không tồn tại (404), quyền không đủ (403), cha lưu trữ hoặc version khác (409 với code riêng). Tránh tiết lộ dữ liệu nhóm khác trong lỗi.

An/Bình mở version 3; An lưu thành version 4; Bình lấy khóa sau vẫn gửi 3 thì 409. Không tự merge hoặc đổi version Bình thành 4 rồi retry. UI giữ form, cho tải bản mới và người dùng quyết định sửa tiếp. Áp dụng tương tự với project và archive/restore.

### Archive/restore cha

- Archive workspace/project cũng khóa workspace, kiểm quyền và version nếu project; không cập nhật cờ riêng mọi con.
- Nếu archive lấy khóa trước, request sửa task sau thấy cha lưu trữ và bị từ chối.
- Nếu sửa task lấy khóa trước, thay đổi đó commit rồi archive cha; đây là thứ tự hợp lệ.
- Restore cha không xóa archived_at riêng của con. Rời nhóm làm bỏ assignee task lưu trữ là ngoại lệ giữ nhất quán đã ghi ở mục 4.
- Cả archive lẫn restore project/task yêu cầu version hiện tại. Workspace chưa có version: thao tác được tuần tự hóa nhưng không hứa phát hiện form đổi tên workspace cũ; đây là giới hạn MVP.

## 6. Vòng đời lời mời

### Tạo/mời lại

1. Sinh token ngẫu nhiên, hash và validate email/role trước transaction; chưa trả token ra ngoài.
2. Khóa workspace, kiểm nhóm hoạt động và quyền mời role yêu cầu; nếu email đã là member trả 409, không đổi role qua lời mời.
3. Đọc pending cũ cùng email. Lấy một mốc DB clock_timestamp() sau khi chờ khóa; cũ quá hạn thì chuyển expired, còn hạn thì revoked, đặt resolved_at.
4. INSERT invitation mới pending, created_at bằng mốc DB đó, expires_at +7 ngày; COMMIT rồi trả link mới cho actor có quyền.

Mời lại lỗi phải rollback trạng thái cũ. Partial unique là chốt chống trùng pending, không đặt now() trong predicate.

Hợp đồng API phần 4 bổ sung: trước khi đóng pending cũ, kiểm actor có quyền quản lý cả role của lời mời cũ. Admin không được thay pending admin bằng pending member/viewer để gián tiếp hủy lời mời admin; owner mới được làm. Target đã là member hoặc token đã accepted không tự đổi role.

### Nhận lời mời

1. Xác thực user và Origin/CSRF. Băm token; lookup nội bộ để biết workspace, không trả dữ liệu lời mời trước kiểm email/quyền.
2. BEGIN → khóa workspace → đọc lại invitation theo token_hash trong transaction. Lookup trước khóa chỉ định tuyến, không phải kết quả kiểm hợp lệ cuối cùng.
3. Kiểm nhóm hoạt động, token pending, email user khớp, inviter hiện tại còn quyền cấp role; người đã có membership nhận 409 theo thiết kế hiện tại, không được thay role.
4. Lấy clock_timestamp() sau khi chờ khóa; kiểm expires_at > mốc đó; UPDATE pending → accepted có điều kiện và RETURNING, dùng cùng mốc cho resolved_at/kiểm hạn. INSERT membership cùng transaction. COMMIT.
5. Nếu bước nào hỏng, rollback cả consume và membership. Lần gọi sau token accepted bị từ chối; không tạo dòng thứ hai.

Dùng thời điểm kiểm/consume làm mốc chấp nhận: token hợp lệ ở mốc đó có thể commit vài ms sau khi hết hạn; không hứa kiểm hạn tại đúng thời điểm COMMIT. now() trong PostgreSQL là mốc đầu transaction, nên không dùng nó như đồng hồ mới sau thời gian chờ khóa dài.

Nếu cần ghi expired khi nhận token hết hạn, service commit chuyển trạng thái expired trước rồi trả lỗi nghiệp vụ; không throw trong transaction làm rollback trạng thái vừa dọn. Cũng có thể chỉ trả lỗi/rollback và để job dọn sau; chọn MVP chỉ trả lỗi, không ghi expired trong đường nhận.

Hủy: khóa workspace, kiểm role của actor đối với role lời mời, chuyển pending → revoked và resolved_at. Job dọn hết hạn chỉ UPDATE pending với expires_at đã qua, không khóa workspace sau khi đã khóa invitation; job không cấp quyền/thêm membership. UPDATE có điều kiện bảo vệ cạnh tranh với nhận/mời lại.

## 7. Session: đăng nhập, reload, logout

### Dữ liệu và token

- Token đăng nhập: 32 byte ngẫu nhiên mã hóa hex (64 ký tự). Cookie giữ token gốc; sessions chỉ lưu SHA-256 token_hash. id phiên UUID là định danh nội bộ, không dùng thay token.
- Chọn synchronizer CSRF token: thêm sessions.csrf_token, text NOT NULL CHECK 64 ký tự hex thường, sinh từ 32 byte ngẫu nhiên độc lập. Đây là giá trị chống CSRF, không phải credential đủ để đăng nhập; không dùng lại token cookie làm CSRF token.
- csrf_token cần trả lại khi reload nên lưu giá trị gốc trong session DB. Quy tắc hash-only áp dụng credential phiên/lời mời, không phải cấm lưu mọi giá trị CSRF. Không log/trả qua URL giá trị nào trong hai loại token; csrf_token chỉ xuất trong response bootstrap phiên và request header.
- CSRF token ổn định trong một phiên để nhiều tab không vô hiệu hóa nhau, phiên mới sinh token khác. Chưa xoay sau mỗi request.

### Đăng ký/login

- Register validate/băm trước INSERT; UNIQUE email xử lý cạnh tranh. Chưa tự login sau register.
- Login rate limit, kiểm Origin/JSON/custom header theo mục 8 trước khi xác minh mật khẩu. Sai email hoặc mật khẩu trả cùng lỗi, kiểm dummy hash khi không có user.
- Sau verify hash ngoài transaction: BEGIN, đọc lại user/hash đang dùng còn khớp, tạo session với id/token/hash/CSRF và created_at/expires_at từ cùng mốc DB, commit rồi mới Set-Cookie. Chưa có đổi/reset mật khẩu trong MVP; nếu bổ sung phải phối hợp khóa user giữa login và reset như một thiết kế mới.
- Nếu browser đã có session hợp lệ thì login trả 409, yêu cầu logout trước khi chuyển tài khoản; tránh âm thầm thay tài khoản trên form ở tab khác. Login đồng thời khi chưa có cookie có thể tạo hai phiên, response cuối quyết định cookie browser; phiên không dùng hết hạn sau 7 ngày. Đây là giới hạn lab, chưa có màn hình quản lý thiết bị.
- Cookie production: tên __Host-teamboard_session, HttpOnly, Secure, SameSite=Lax, Path=/, không Domain, Max-Age theo thời gian còn lại. Dev HTTP localhost dùng tên teamboard_session_dev và Secure=false qua config riêng. Production không chấp nhận config cookie dev.

### Reload và request

- Frontend gọi GET phiên/me (URL cuối cùng chốt ở API); backend tra hash cookie, JOIN user, kiểm hạn bằng DB clock_timestamp(). Trả user công khai + csrfToken, Cache-Control: no-store; không trả cookie token/hash/id nội bộ không cần thiết.
- Frontend giữ user/cache/CSRF trong RAM, cookie do browser quản lý; request fetch gửi credentials phù hợp.
- Mỗi mutation vào workspace kiểm lại phiên bằng truy vấn không giữ khóa session sau khi đã chờ khóa workspace, cùng với quyền hiện tại; không chỉ tin auth từ trước lúc chờ.
- Phiên hết hạn hoặc đã logout: 401; frontend bỏ dữ liệu riêng tư và về login. Lỗi DB/mạng không bị đổi thành 401 giả.

### Logout và nhiều tab

- Logout là POST có Origin/CSRF và session hợp lệ; DELETE đúng phiên, commit rồi clear cookie với cùng name/path/domain config. Request bắt đầu sau logout commit bị từ chối.
- Request đã qua kiểm phiên trước logout có thể hoàn tất. MVP không khóa session suốt mọi mutation, không hứa hủy ngược tác vụ đang chạy; thu hồi phiên có hiệu lực ở lần kiểm tiếp theo.
- Logout một thiết bị không xóa phiên thiết bị khác. Cùng browser nhiều tab dùng cookie chung; dùng BroadcastChannel báo logout để bỏ UI cache, nhưng backend vẫn là nơi quyết định phiên hợp lệ.
- Phiên đã mất/hết hạn: logout có thể nhận 401; frontend vẫn xóa state cục bộ. Endpoint không dùng GET để logout.
- Job DELETE phiên hết hạn theo index không thay điều kiện kiểm hạn mỗi request.

## 8. CSRF, Origin và CORS trong luồng cookie

CSRF: trang lạ có thể khiến browser gửi cookie của người dùng tới ứng dụng. HttpOnly ngăn JavaScript đọc cookie, không ngăn browser tự gửi cookie.

Thiết kế TeamBoard kết hợp các lớp sau; đây là lựa chọn ứng dụng, không coi CORS hoặc SameSite là đủ:

| Loại request | Quy tắc |
|---|---|
| GET/HEAD đọc | Không đổi trạng thái nghiệp vụ, không gia hạn phiên; response riêng tư no-store |
| OPTIONS preflight | Chỉ trả policy CORS, không gọi nghiệp vụ hoặc đòi session/CSRF |
| POST register/login | Origin chính xác trong TRUSTED_FRONTEND_ORIGINS; Content-Type application/json; X-TeamBoard-Client: web; chưa có CSRF phiên |
| Mutation đã login, gồm logout và nhận mời | Các kiểm tra trên + cookie session hợp lệ + X-CSRF-Token khớp csrf_token của chính phiên |

- Allowlist origin cấu hình đầy đủ scheme/host/port, không wildcard hoặc khớp suffix. Thiếu Origin, Origin:null, giá trị không hợp lệ/không được phép: từ chối mutation 403. TeamBoard MVP là browser API; curl/test phải gửi header hợp lệ, không tạo đường bypass khi header thiếu.
- X-TeamBoard-Client là marker cố định, không phải bí mật hoặc xác thực; nó buộc cross-origin browser qua preflight. Request JSON vẫn phải qua kiểm Origin/token, không suy ra chỉ có custom header là người dùng hợp lệ.
- Token CSRF so bằng hàm constant-time sau khi kiểm định dạng/độ dài; token của phiên khác hoặc thiếu/sai trả 403 với code riêng CSRF_INVALID (tên chính thức chốt ở API).
- Bootstrap GET nếu có Origin lạ thì từ chối, không phản chiếu origin hoặc trả CORS header cho origin lạ. GET cùng origin có thể thiếu Origin; SOP/CORS giữ trang lạ không đọc được token. Không hỗ trợ JSONP.
- Deploy frontend/API cùng origin qua Caddy. Dev ưu tiên Vite proxy. Bài khác origin cấu hình cả allowlist Origin và CORS credentials: origin cụ thể, Vary: Origin; cho phép Content-Type, X-TeamBoard-Client, X-CSRF-Token. Cookie SameSite=Lax yêu cầu môi trường dev khác origin nhưng cùng site phù hợp (ví dụ localhost khác cổng); không tự hạ sang SameSite=None chỉ để hết lỗi.
- Cookie và CSRF không chống được XSS đã chạy trong chính origin ứng dụng. Giữ hiển thị text an toàn, CSP phù hợp và không nhét secret server vào bundle.
- Đăng nhập khác ở tab khác làm cookie/CSRF hiện tại có thể lệch RAM. Khi CSRF_INVALID, tải lại bootstrap, giữ form và yêu cầu người dùng gửi lại; không tự lặp mutation sau khi đổi danh tính. Khi logout/đổi user phải xóa toàn bộ cache riêng tư.

## 9. Những gì transaction không tự giải quyết

- Mất response sau commit: không có exactly-once từ HTTP chỉ bằng BEGIN/COMMIT.
- Form cũ: khóa ngắn không thể giữ suốt lúc người dùng mở màn hình; cần version.
- Email verification: mời đúng chuỗi email chưa chứng minh sở hữu hộp thư, lab dùng dữ liệu giả.
- Quyền trong SQL thủ công: tối thiểu một owner và role assignee hiện dựa luồng ứng dụng cùng khóa; FK/unique chỉ bảo vệ phần đã mô tả.
- Cache/realtime frontend: database đúng không làm tab khác tự đổi ngay; MVP tải lại/refetch, realtime đến chặng 9.

## 10. Kịch bản kiểm chứng khi triển khai

Chưa chạy các kiểm tra này. Integration phải dùng PostgreSQL thật trong database test riêng, ít nhất hai connection thật. Dùng barrier/latch để điều khiển request đang giữ/chờ khóa; không chỉ sleep rồi hy vọng có race. Test rollback tiêm lỗi có chủ ý giữa các bước. Browser CSRF/CORS dùng Playwright với frontend/API và origin đối chứng.

| Mã | Kịch bản | Điều cần quan sát |
|---|---|---|
| TX-01 | INSERT owner lỗi sau tạo workspace | Không còn workspace vừa tạo |
| TX-02 | Chuyển owner lỗi sau hạ owner cũ | Owner cũ và role target nguyên trạng |
| TX-03 | Hai chuyển owner từ cùng actor | Một thắng, request sau kiểm lại mất quyền; đúng một owner |
| TX-04 | Giao task và gỡ member/hạ viewer, thử cả thứ tự khóa | Không task nào còn giao sai người; version tăng nếu bị bỏ assignee |
| TX-05 | Sửa task và archive cha, thử cả thứ tự | Sửa trước archive hợp lệ hoặc bị chặn sau archive |
| TX-06 | Hai form cùng version, cùng nhóm hoặc hai API instance | Một ghi, một conflict; không ghi đè và không đổi version ngầm |
| TX-07 | Hai request nhận cùng token | Một membership và một accepted; lần còn lại bị từ chối |
| TX-08 | Nhận mời cạnh tranh mời lại/hủy/hạ quyền inviter | Kết quả theo bên giữ khóa trước, không chấp nhận token cũ sau revoke |
| TX-09 | Token còn hạn đầu request, hết hạn trong lúc chờ khóa | Kiểm lại đồng hồ mới và từ chối; không tạo membership |
| TX-10 | Chờ khóa quá hạn / tiêm deadlock | Rollback, trả connection đúng; retry giới hạn không lặp side effect |
| AUTH-01 | Reload, hai tab cùng phiên và logout | CSRF ổn định, cookie không đọc từ JS, phiên cũ bị từ chối sau logout |
| AUTH-02 | Cookie thiếu/sai/hết hạn hoặc DB unavailable | 401 đúng loại; lỗi hạ tầng không giả là mất phiên |
| AUTH-03 | Origin xấu/null/thiếu, form POST và custom header giả | Mutation bị chặn, có đối chứng origin hợp lệ thành công |
| AUTH-04 | CSRF thiếu/sai/phiên khác | 403, không đổi dữ liệu; token đúng của phiên hiện tại thành công |
| AUTH-05 | Same-site khác origin và cross-site độc hại | Preflight/policy/cookie thực tế đúng; curl thành công không chứng minh browser đúng |
| AUTH-06 | Mất response sau commit, frontend retry thủ công | UI không báo chắc thất bại; không tự lặp POST tạo dữ liệu |

## 11. Nghiệm thu phần 3 và bước tiếp theo

Đã có quy tắc transaction/khóa, luồng tạo nhóm/chuyển owner, member/assignee, version/archive, lời mời, login/reload/logout, CSRF và kịch bản kiểm chứng. Đã phân biệt bảo đảm DB, bảo đảm luồng ứng dụng và giới hạn MVP.

Phần 3 hoàn thành ở mức thiết kế tài liệu; người học đã đọc và xác nhận coi phần này hoàn tất. Hợp đồng endpoint/response/error/query chính thức của MVP hiện ở [API.md](API.md); các tên dự kiến ở phần trên được cụ thể hóa bởi API.md, không có nghĩa API đã chạy. Sau đó seed/migration và kiểm chứng ở phần 5. Không coi tài liệu này là ứng dụng đã an toàn hoặc test đã xanh.

Nguồn cơ chế đã đối chiếu: [PostgreSQL locking](https://www.postgresql.org/docs/current/explicit-locking.html), [transaction isolation](https://www.postgresql.org/docs/current/transaction-iso.html), [date/time functions — now và clock_timestamp](https://www.postgresql.org/docs/current/functions-datetime.html), [OWASP CSRF Prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html). Chính sách khóa thô theo workspace và giới hạn retry là quyết định TeamBoard, không phải cấu hình tự động có sẵn của thư viện.
