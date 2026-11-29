# Chặng 2 — thiết kế dữ liệu và hợp đồng API

Trạng thái: đã soạn phần 2A–2B — cột/ràng buộc/index cơ sở bảy bảng MVP. Tiếp theo phần 3: transaction/cạnh tranh và phiên/CSRF. Chưa có schema SQL/Drizzle, database, API hoặc test chạy thật.

## Mục tiêu của chặng

Chuyển đặc tả hành vi của [chặng 1](THIET-KE.md) thành thiết kế dữ liệu và cách frontend/backend trao đổi với nhau.

Đầu ra dự kiến:

- DU-LIEU.md: ERD, từ điển cột, khóa ngoại, unique/check, index, lưu trữ và các thao tác transaction.
- API.md (tạo khi tới phần API): endpoint, request/response, cookie/CSRF, validation, lỗi, phân trang và version.
- Kế hoạch seed/migration và kiểm chứng dữ liệu cũ, quyền và cạnh tranh; việc chạy migration chỉ có bằng chứng khi đã dựng môi trường thật.

## Các phần

1. [x] Thực thể và quan hệ: đã soạn và trình bày bảy bảng/ERD logic; không có bài kiểm tra mức hiểu người học.
2. [x] Cột/kiểu dữ liệu, khóa, ràng buộc và index cơ sở PostgreSQL: bảy bảng ở mức thiết kế tài liệu; còn rà metadata CSRF/query với phần 3–4.
3. [ ] Transaction và cạnh tranh: owner, lời mời, membership/assignee, version, phiên/CSRF.
4. [ ] Hợp đồng API và lỗi, request/response, tìm/lọc/sắp xếp/phân trang.
5. [ ] Seed, migration, kịch bản kiểm chứng và rà tính nhất quán trước triển khai.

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
