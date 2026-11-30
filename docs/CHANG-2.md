# Chặng 2 — thiết kế dữ liệu và hợp đồng API

Trạng thái: đã soạn đủ thiết kế phần 1–5 — dữ liệu, transaction/phiên/CSRF, hợp đồng API và kế hoạch seed/migration/kiểm chứng. Người học đã đọc phần 3–4 và yêu cầu phần 5. Chưa có schema SQL/Drizzle, database, API hoặc test chạy thật; toàn chặng vẫn [~] vì còn yêu cầu thực hành.

## Mục tiêu của chặng

Chuyển đặc tả hành vi của [chặng 1](THIET-KE.md) thành thiết kế dữ liệu và cách frontend/backend trao đổi với nhau.

Đầu ra dự kiến:

- DU-LIEU.md: ERD, từ điển cột, khóa ngoại, unique/check, index, lưu trữ và các thao tác transaction.
- API.md: endpoint, request/response, cookie/CSRF, validation, lỗi, phân trang và version đã soạn ở phần 4.
- TRANSACTION.md: quy tắc khóa, transaction, cạnh tranh và phiên/CSRF; đọc kỹ phần tư duy này.
- Kế hoạch seed/migration và kiểm chứng dữ liệu cũ, quyền và cạnh tranh; việc chạy migration chỉ có bằng chứng khi đã dựng môi trường thật.

## Các phần

1. [x] Thực thể và quan hệ: đã soạn và trình bày bảy bảng/ERD logic; không có bài kiểm tra mức hiểu người học.
2. [x] Cột/kiểu dữ liệu, khóa, ràng buộc và index cơ sở PostgreSQL: bảy bảng ở mức thiết kế tài liệu; đã đồng bộ CSRF/query với phần 3–4.
3. [x] Transaction và cạnh tranh: đã soạn quy trình owner, lời mời, membership/assignee, version, phiên/CSRF và kịch bản test; chưa chạy thật.
4. [x] Hợp đồng API và lỗi, request/response, tìm/lọc/sắp xếp/phân trang đã soạn; chưa có endpoint/test chạy thật.
5. [x] Kế hoạch seed, migration, kịch bản kiểm chứng và rà tính nhất quán trước triển khai; chưa có script hoặc bằng chứng chạy thật.

Không tạo bảng cho bình luận, file hoặc thông báo khi chưa tới tính năng đó.

## Phần 1: Đi từ hành vi tới bảng

Đọc kèm [DU-LIEU.md](DU-LIEU.md). Mô hình hiện tại là thiết kế logic để giải thích; chưa phải schema cuối cùng có thể chạy.

Ví dụ: An và Bình cùng làm website bán sách.

| Hành vi | Dữ liệu cần giữ |
|---|---|
| An đăng ký | Một user: email, password hash, thời điểm tạo |
| An login trên laptop và điện thoại | Hai session riêng cùng thuộc An |
| An tạo Nhóm Web | Một workspace và membership owner của An, cùng thành công hoặc cùng hủy |
| An mời Bình | Một invitation pending; Bình chưa thành member chỉ vì được mời |
| Bình nhận lời mời | Một membership của Bình; invitation được tiêu thụ một lần |
| An tạo Website bán sách | Một project thuộc Nhóm Web |
| An giao Làm đăng nhập cho Bình | Một task thuộc project, creator là An, assignee là Bình |

### Vì sao cần memberships?

Nếu đặt role trong users, một người sẽ chỉ có một role chung cho toàn ứng dụng. TeamBoard cần một người là owner ở nhóm A nhưng viewer ở nhóm B, nên role nằm trên quan hệ user–workspace.

Ví dụ minh họa, id ngắn chỉ để đọc:

| user | workspace | role |
|---|---|---|
| An | Nhóm Web | owner |
| Bình | Nhóm Web | member |
| An | Nhóm Học | viewer |

Đó là quan hệ nhiều–nhiều: một user vào nhiều nhóm, một nhóm có nhiều user. memberships lưu từng lần tham gia đó và role tương ứng.

### Invitation khác membership

Invitation là lời đề nghị tham gia, có thể chưa được nhận, hết hạn hoặc bị hủy. Membership là quyền thành viên hiện tại. Nhầm hai thứ sẽ làm người được mời có quyền quá sớm.

Khi người nhận đúng email chấp nhận, backend kiểm điều kiện rồi consume lời mời và tạo membership trong một transaction. Chi tiết constraint/khóa học ở phần 2–3.

### Session khác user

User là tài khoản lâu dài; session là một lần đăng nhập. An có hai session thì logout trên laptop chỉ hủy session laptop, không xóa user và không ảnh hưởng session điện thoại theo thiết kế MVP.

### Creator khác assignee

Task có thể do An tạo nhưng giao Bình. Bình rời nhóm thì assignee được bỏ, task và creator vẫn còn. Vì vậy không dùng chung một cột để lưu cả người tạo lẫn người phụ trách.

### Quan hệ dữ liệu khác quyền

Task thuộc project, project thuộc workspace, nhưng biết id không đủ để xem. Backend vẫn xác minh user có membership trong workspace và có role cho thao tác.

Khóa ngoại bảo vệ quan hệ tồn tại; không tự thay thế kiểm quyền, quy tắc assignee hoặc trạng thái cha lưu trữ.

## Phạm vi buổi bắt đầu

Đã soạn bản đồ bảy bảng và ERD logic. Phần tiếp theo sẽ chọn các cột, kiểu và ràng buộc cụ thể, đặc biệt cách bảo đảm đúng một owner và task không bị giao sai workspace. Chưa đánh dấu xong toàn chặng 2 hoặc coi sơ đồ là database đã dựng.

## Phần 2A: Đọc cột và ràng buộc của bốn bảng đầu

Thiết kế chi tiết ở [DU-LIEU.md mục 6](DU-LIEU.md#6-phần-2a--cột-và-ràng-buộc-bốn-bảng-đầu).

- uuid: kiểu id; timestamptz: thời điểm; text: chuỗi. archived_at có NULL nghĩa là chưa lưu trữ riêng.
- PK xác định một dòng; NOT NULL bắt buộc có dữ liệu; UNIQUE chống trùng; FK yêu cầu quan hệ tồn tại; CHECK giới hạn giá trị.
- users có email unique nhưng không có role chung. sessions có user_id và hash cookie, hai thiết bị có hai dòng phiên.
- memberships dùng PK ghép workspace_id/user_id: lặp user ở nhóm khác được, lặp cặp trong cùng nhóm thì không.
- Index hỗ trợ cách tìm dữ liệu cụ thể, không lập cho mọi cột. Cột role có ít giá trị vẫn có thể hữu ích trong partial unique để bảo vệ nghiệp vụ.

Điểm dễ nhầm: UNIQUE có điều kiện cho owner chỉ ngăn owner thứ hai, không bắt buộc có owner đầu tiên. Transaction tạo/chuyển nhóm giữ điều kiện tối thiểu. Chuyển owner phải khóa workspace và kiểm lại quyền sau khi lấy khóa; không chỉ kiểm quyền trước BEGIN.

Ví dụ khi chuyển từ An sang Bình: trong một transaction hạ An xuống admin rồi nâng Bình thành owner. Nếu nâng Bình lỗi, rollback nên An vẫn owner. Không nâng Bình trước khi hạ An vì partial unique sẽ chặn hai owner.

Chưa dựng DB để chạy ví dụ. Phần tiếp theo: cột/ràng buộc projects, tasks và invitations; sau đó rà transaction, phiên/CSRF và hợp đồng API.

## Phần 2B: Project, task và lời mời

Thiết kế chi tiết ở [DU-LIEU.md mục 7](DU-LIEU.md#7-phần-2b--projects-tasks-và-invitations).

### Task giữ workspace_id có bị thừa không?

Có thể suy ra workspace từ project, nhưng mình chọn giữ thêm workspace_id trong task để lọc theo nhóm và kiểm assignee cùng nhóm. Dữ liệu dư phải có ràng buộc bảo vệ:

- FK (project_id, workspace_id) trỏ đúng cặp project/nhóm.
- FK (workspace_id, assignee_user_id) trỏ membership của người được giao.

Ví dụ project p1 thuộc nhóm A. Client gửi task với project p1 nhưng workspace B thì FK ghép từ chối. Không có FK ghép, hai giá trị có thể đều tồn tại riêng mà ghép thành quan hệ sai.

### Có membership chưa đủ để được giao việc

Viewer cũng là thành viên. FK chứng minh có membership nhưng backend phải kiểm role. Khi rời nhóm/hạ viewer, transaction bỏ assignee trước và tăng version task, sau đó đổi/xóa membership. Tác giả vẫn trỏ user nên không biến mất.

### Pending chưa chắc còn hạn

Một lời mời có status pending vẫn có thể quá expires_at. Thời gian trôi không tự sửa cột status. Vì vậy backend phải kiểm cả status và hạn khi nhận.

Mời lại sẽ đóng pending cũ, tạo token mới trong cùng transaction. Unique có điều kiện ngăn hai pending cho cùng nhóm/email; không đọc ngược token từ hash để gửi lại link.

### Lưu trữ và quyền có ảnh hưởng danh sách

Task chưa lưu trữ nhưng project cha đã lưu trữ thì task không được xuất hiện trong danh sách hoạt động/việc của tôi mặc định. Query phải xét trạng thái cha; chỉ lọc task.archived_at là chưa đủ.

### Mốc Git

Sau phần 2B có một nhóm tài liệu nhất quán về cả bảy bảng, phù hợp review và commit/push. Commit chỉ ghi nhận thiết kế, không tuyên bố đã tạo database. Người học tự chạy Git; phần tiếp theo mới hoàn thiện transaction, CSRF và API.

## Phần 3: Cách thay đổi dữ liệu mà vẫn giữ đúng quy tắc

Tài liệu chính: [TRANSACTION.md](TRANSACTION.md). Đây là phần nên đọc kỹ hơn schema vì mình cần hiểu request xen kẽ và lỗi giữa chừng, không chỉ danh sách cột.

Thứ tự đọc:

1. Mục 1–2: transaction không tự chống mọi race; cùng workspace dùng một khóa dòng chung, đọc lại quyền sau khi lấy khóa.
2. Mục 3–6: lần theo tạo nhóm/chuyển owner, gỡ thành viên/giao task, version/archive, nhận/mời lại lời mời. Với mỗi ví dụ, đổi thứ tự bên lấy khóa trước để thấy kết quả.
3. Mục 7–8: phiên cookie, synchronizer CSRF token độc lập, reload/logout, Origin và CORS.
4. Mục 9–10: giới hạn và cách viết test cạnh tranh bằng hai connection/barrier, không coi lý thuyết là bằng chứng chạy thật.

Lựa chọn để giữ MVP dễ kiểm chứng: mọi mutation cùng nhóm khóa workspace rồi kiểm lại quyền/cha và ghi. Đây là giải pháp có đánh đổi throughput, sẽ đo ở chặng 10. Khóa không giữ suốt lúc mở form nên vẫn cần version.

Sau phần 3 đã có một mốc tài liệu độc lập để commit. Chặng 2 còn phần API và seed/migration, chưa hoàn thành toàn chặng. Không cần dừng học để nhớ hết cú pháp; có thể hỏi lại theo tình huống.

## Phần 4: Frontend và backend thống nhất cách nói chuyện

Tài liệu chính: [API.md](API.md). Hợp đồng API là lời hứa về request được chấp nhận, response và lỗi, không phải code route đã viết.

Ví dụ người dùng chuyển task sang đang làm:

```text
Frontend gửi PATCH task với {version: 3, status: "in_progress"}
Backend kiểm phiên/CSRF, quyền và transaction phần 3
  → Đúng: 200, trả task mới version 4
  → Form cũ: 409 VERSION_CONFLICT
  → Chưa đăng nhập: 401 AUTH_REQUIRED
  → Viewer: 403 FORBIDDEN
  → Task nhóm khác: 404 NOT_FOUND
```

Cùng một lỗi HTTP có thể có nhiều nguyên nhân, nên body có error.code. Giao diện dùng code để chọn cách xử lý, không so chuỗi message tiếng Việt.

Thứ tự đọc:

1. API.md mục 1–3: envelope data/meta, header/cookie/bootstrap và DTO trả ra ngoài.
2. Mục 4–6: error code, PATCH, null so với bỏ field, query/phân trang.
3. Mục 7–11: 34 cặp method/path; chưa cần học thuộc URL, tra theo nhóm tính năng.
4. Mục 12–13: cache/form sau response và truy vết FR/test.

Các lựa chọn đã cụ thể hóa: GET /api/auth/session cho bootstrap; list trả total trong JSON meta; archive filter dựa trạng thái hiệu lực gồm cha; PATCH project/task phải có version và field thay đổi; token mời không vào query/log; không có DELETE dữ liệu công việc vĩnh viễn.

API không trả toàn bộ bảng database. Ví dụ task có createdBy/assignee summary để frontend hiển thị; không trả password_hash/token_hash hoặc cho client tự đặt creator/workspace/role.

Phần 4 hoàn tất ở mức tài liệu. Kế hoạch thực hành tiếp nối ở phần 5 bên dưới.

## Phần 5: Chuẩn bị dữ liệu và cách chứng minh hệ thống đúng

Tài liệu chính: [SEED-MIGRATION-KIEM-CHUNG.md](SEED-MIGRATION-KIEM-CHUNG.md).

Ba khái niệm cần nắm:

- **Migration:** thay đổi database theo phiên bản, ví dụ thêm bảng hoặc cột mà vẫn giữ dữ liệu cũ.
- **Seed:** tạo dữ liệu mẫu để học và thử giao diện, gồm nhiều người có quyền khác nhau.
- **Kiểm chứng:** chạy các tình huống đúng/sai và đối chiếu kết quả, ví dụ viewer sửa task bị từ chối hoặc transaction lỗi phải rollback.

Thứ tự đọc:

1. Mục 1–4: phân biệt công việc, DB dev/demo/test và bộ mẫu 6 user, 3 workspace, 8 membership, 3 project, 12 task.
2. Mục 5–6: schema → sinh SQL → review → migrate; thử nâng phiên bản khi DB đã có dữ liệu và thử migration lỗi.
3. Mục 7–9: backup/restore, ma trận 12 nhóm kiểm chứng và dữ liệu đo tải để sau.
4. Mục 10: thứ tự triển khai và phân biệt hoàn thành thiết kế với hoàn thành thực hành.

Đầu ra phần này là kế hoạch có thể dùng khi code, chưa phải file migration hoặc seed script. Các kiểm tra đều chưa chạy. Thiết kế chặng 2 đã đủ để bắt đầu khởi tạo; giữ chặng 2 [~] và hoàn thành phần thực hành khi dựng các luồng ở chặng tiếp theo. Đây là mốc tài liệu phù hợp để commit/push bằng lệnh do người học tự chạy.
