# TeamBoard — thiết kế dữ liệu

Phiên bản 0.4: mô hình logic, cột/ràng buộc/index bảy bảng MVP và CSRF token phiên. Nguồn nghiệp vụ: [THIET-KE.md](THIET-KE.md); quy tắc ghi/cạnh tranh ở [TRANSACTION.md](TRANSACTION.md). Chưa phải schema SQL/Drizzle chạy được, chưa áp dụng migration hoặc kiểm chứng database thật.

## 1. Bảy bảng trong bản đầu

| Bảng | Trách nhiệm | Thuộc tính chính dự kiến |
|---|---|---|
| users | Danh tính tài khoản toàn ứng dụng | id, email, password_hash, created_at |
| sessions | Các lần đăng nhập độc lập | id, user_id, token_hash, csrf_token, expires_at, created_at |
| workspaces | Nhóm, ranh giới dữ liệu | id, name, archived_at, created_at, updated_at |
| memberships | Thành viên hiện tại và role theo nhóm | workspace_id, user_id, role, joined_at |
| invitations | Lời mời chưa hoặc đã được xử lý | id, workspace_id, email, role, invited_by, token_hash, status, created_at, expires_at, resolved_at, accepted_by |
| projects | Dự án thuộc nhóm | id, workspace_id, name, description, created_by, archived_at, version, created_at, updated_at |
| tasks | Công việc thuộc dự án | id, workspace_id, project_id, title, description, status, created_by, assignee_user_id, due_date, archived_at, version, created_at, updated_at |

Chi tiết kiểu SQL/nullable/default ở mục 6–7; phiên/CSRF ở TRANSACTION.md mục 7–8. Chọn lưu workspace_id trực tiếp trong tasks cùng FK ghép tới projects và memberships để bảo vệ quan hệ cùng nhóm; không tin giá trị workspace_id do client tự gán.

## 2. ERD logic

Sơ đồ biểu diễn quan hệ nghiệp vụ, chưa mô tả toàn bộ khóa/ràng buộc SQL. Dòng membership là quan hệ thành viên hiện tại; creator/assignee/inviter là các liên kết tài khoản khác nhau.

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : "có phiên"
    USERS ||--o{ MEMBERSHIPS : "tham gia"
    WORKSPACES ||--|{ MEMBERSHIPS : "có thành viên"
    WORKSPACES ||--o{ INVITATIONS : "có lời mời"
    USERS ||--o{ INVITATIONS : "gửi lời mời"
    WORKSPACES ||--o{ PROJECTS : "chứa dự án"
    USERS ||--o{ PROJECTS : "tạo dự án"
    PROJECTS ||--o{ TASKS : "chứa công việc"
    WORKSPACES ||--o{ TASKS : "phạm vi nhóm"
    MEMBERSHIPS o|--o{ TASKS : "thành viên được giao"
    USERS ||--o{ TASKS : "tạo công việc"
    USERS o|--o{ TASKS : "được giao"
```

- Một user có thể chưa tham gia nhóm nào, có nhiều phiên, tạo/được giao nhiều task.
- Một workspace khi được tạo thành công có ít nhất một membership owner.
- Một project thuộc đúng một workspace. Một task thuộc đúng một project.
- Task luôn có creator; có thể không có assignee. Hai liên kết cùng trỏ user nhưng mang ý nghĩa khác.
- Assignee còn được ràng buộc tới cặp membership (workspace_id, user_id). Role đủ quyền vẫn do nghiệp vụ kiểm; creator trỏ user thay vì membership để giữ tác giả khi rời nhóm.
- Chưa vẽ liên kết invitation với user nhận theo email: user có thể chưa đăng ký lúc được mời. Khi nhận, backend phải xác minh email tài khoản khớp lời mời.

## 3. Ví dụ trạng thái dữ liệu

Id trong ví dụ là nhãn minh họa, không phải quyết định kiểu khóa SQL.

```text
users
  u-an: an@example.com
  u-binh: binh@example.com

workspaces
  w-web: Nhóm Web

memberships
  (w-web, u-an): owner
  (w-web, u-binh): member

projects
  p-books: Website bán sách, workspace = w-web, creator = u-an

tasks
  t-login: Làm đăng nhập, project = p-books
           creator = u-an, assignee = u-binh, status = todo
```

Muốn xác định nhóm của t-login: task → project p-books → workspace w-web. Muốn xác định quyền của Bình: membership (w-web, u-binh). Nếu Bình rời nhóm, bỏ assignee và membership trong transaction; creator của task không đổi.

## 4. Những bất biến cần thiết kế ràng buộc

| Bất biến nghiệp vụ | Thiết kế tiếp theo cần làm |
|---|---|
| Email chuẩn hóa không trùng | Unique và quy tắc chuẩn hóa trước ghi |
| Một user chỉ tham gia một lần trong mỗi workspace | Khóa/unique theo cặp workspace–user |
| Workspace đúng một owner | Chọn biểu diễn owner, constraint và transaction chuyển quyền; unique đơn lẻ chỉ giới hạn tối đa, không bảo đảm tối thiểu |
| Session thuộc user có thật, token gốc không nằm trong DB | FK, token hash, expiry và CSRF gắn phiên |
| Project/task không trỏ cha không tồn tại | FK và chính sách khi xóa vật lý; MVP chỉ lưu trữ |
| Assignee đủ role và cùng workspace | Chọn FK phù hợp kết hợp kiểm quyền/khóa; FK tới users một mình chưa đủ |
| Gỡ member không để task đang giao sai người | Bỏ assignee + thay membership cùng transaction, xử lý cả giao task đồng thời |
| Invitation chỉ nhận một lần và không trùng pending | Trạng thái, unique phù hợp và consume có điều kiện |
| Sửa bằng version cũ không ghi đè | UPDATE kiểm version, tăng version khi ghi thành công |
| Cha lưu trữ chặn ghi con | Kiểm trạng thái trong nghiệp vụ/transaction; FK không bảo vệ điều này |

Role owner nằm ở memberships theo đặc tả. Không thêm owner_id vào workspaces để tránh hai nguồn sự thật. Mục 6 chọn partial unique index bảo vệ tối đa một owner, kết hợp transaction nghiệp vụ cho ít nhất một owner; ERD không tự bảo đảm điều này.

## 5. Những phần còn lại sau thiết kế cột/index

- Từ điển cột cơ sở/type/PK/FK/null/default/check/index đã có ở mục 6–7, gồm csrf_token của session; còn rà với API query thực tế.
- Thiết kế cạnh tranh đã có trong TRANSACTION.md; còn triển khai và kiểm chứng trên database thật.
- API contract đã có trong API.md; kế hoạch seed/migration ở SEED-MIGRATION-KIEM-CHUNG.md. Còn seed script, schema Drizzle và migration chạy được; chưa có test đối chiếu query/index.
- Comment, attachment, notification và bảng mở rộng chỉ bổ sung khi tới chức năng.

Đã bổ sung bốn bảng đầu ở mục 6, ba bảng còn lại ở mục 7, transaction/phiên/CSRF ở TRANSACTION.md và hợp đồng API ở API.md. Kế hoạch seed/migration/kiểm chứng đã có trong [phần 5](SEED-MIGRATION-KIEM-CHUNG.md); thực hành còn chờ code/database. Chưa đánh dấu hoàn thành toàn chặng 2.

## 6. Phần 2A — cột và ràng buộc bốn bảng đầu

Các bảng sau là quyết định thiết kế để triển khai, chưa phải migration đã chạy. NULL nghĩa là chưa có giá trị; PK là khóa chính, FK là khóa ngoại, UNIQUE chống trùng, CHECK giới hạn giá trị, DEFAULT dùng khi INSERT không truyền cột đó.

### 6.1. Quy ước chung

- ID riêng của tài khoản/phiên/nhóm dùng PostgreSQL uuid, được backend tạo ngẫu nhiên. Id công khai không phải bằng chứng quyền hoặc token đăng nhập.
- Tên cột SQL snake_case, JSON API camelCase. Map tại ranh giới backend.
- Thời điểm dùng timestamptz; cài timezone kết nối UTC, API xuất ISO UTC. Kiểu này lưu thời điểm, không giữ tên múi giờ gốc của người dùng. Ngày hạn task sẽ dùng date ở phần sau.
- created_at DEFAULT now(); updated_at được câu UPDATE của ứng dụng đặt lại, không tự thay đổi chỉ vì khai báo DEFAULT.
- Validation API vẫn dùng Zod, constraint bảo vệ thêm tại database. Lỗi unique/FK/check phải được map thành lỗi API phù hợp; không trả nguyên lỗi SQL.

### 6.2. users — tài khoản

| Cột | Kiểu PostgreSQL | Quy tắc | Ý nghĩa |
|---|---|---|---|
| id | uuid | PK, NOT NULL | Định danh tài khoản |
| email | text | NOT NULL, UNIQUE; CHECK độ dài 1–254 và bằng lower(btrim(email)) | Email chuẩn hóa trước khi lưu |
| password_hash | text | NOT NULL, CHECK không rỗng | Chuỗi scrypt gồm tham số, salt và hash; không lưu mật khẩu gốc |
| created_at | timestamptz | NOT NULL, DEFAULT now() | Thời điểm tạo |

Zod kiểm định dạng email và độ dài mật khẩu; DB không tái tạo toàn bộ email validator hoặc kiểm độ dài mật khẩu gốc qua hash. Hai request đăng ký cùng email thì UNIQUE là chốt chặn cuối, không dựa vào SELECT kiểm trước. UNIQUE email đã tạo index phục vụ login, không thêm index email giống hệt.

Không có role toàn ứng dụng trong users. Chưa có sửa email, hard delete user hay email_verified ở MVP; không coi email đã xác minh. Khi thêm verification sẽ migration riêng.

### 6.3. sessions — lần đăng nhập

| Cột | Kiểu PostgreSQL | Quy tắc | Ý nghĩa |
|---|---|---|---|
| id | uuid | PK, NOT NULL | Định danh nội bộ của phiên |
| user_id | uuid | NOT NULL, FK users(id), ON DELETE CASCADE | Phiên thuộc tài khoản nào |
| token_hash | text | NOT NULL, UNIQUE, CHECK 64 ký tự hex thường | SHA-256 token cookie ngẫu nhiên |
| csrf_token | text | NOT NULL, CHECK 64 ký tự hex thường | Token chống CSRF ngẫu nhiên độc lập, ổn định trong phiên; không phải credential đăng nhập |
| created_at | timestamptz | NOT NULL, DEFAULT now() | Thời điểm tạo phiên |
| expires_at | timestamptz | NOT NULL, CHECK expires_at > created_at | Hạn tuyệt đối, ứng dụng đặt 7 ngày từ tạo phiên |

- Cookie giữ token ngẫu nhiên, không phải session id. Server băm token rồi tìm bằng token_hash, kiểm expires_at và user còn hợp lệ.
- Không log/lưu token cookie gốc; id phiên không dùng thay token. UNIQUE token_hash có index phục vụ lookup.
- Logout xóa dòng phiên hiện tại. Hết hạn phải bị từ chối dù chưa chạy dọn dữ liệu.
- Index sessions(user_id) phục vụ tìm/hủy các phiên theo tài khoản; sessions(expires_at) phục vụ dọn phiên hết hạn. Không thêm last_seen/ghi mỗi request ở MVP.
- FK cascade là chính sách dọn phiên nếu user bị xóa bằng quy trình tương lai; chưa có endpoint xóa tài khoản. Các FK khác có thể chặn xóa user để bảo vệ dữ liệu tác giả.
- Không dùng CHECK expires_at > now(): thời gian trôi không tự chạy lại CHECK để vô hiệu hóa phiên. Hạn được kiểm trong truy vấn xác thực.
- Chọn synchronizer CSRF token: lưu giá trị csrf_token để cấp lại khi reload, frontend giữ RAM và gửi header; không log/đưa URL. Hash-only áp dụng token cookie đăng nhập, không áp dụng giá trị chống CSRF này. Chi tiết kiểm Origin/CSRF, login/reload/logout ở TRANSACTION.md mục 7–8; chưa triển khai/test bảo mật phiên.

### 6.4. workspaces — nhóm

| Cột | Kiểu PostgreSQL | Quy tắc | Ý nghĩa |
|---|---|---|---|
| id | uuid | PK, NOT NULL | Định danh nhóm |
| name | text | NOT NULL; CHECK char_length 1–100, bằng btrim(name) | Tên đã chuẩn hóa |
| archived_at | timestamptz | NULL mặc định | NULL là chưa lưu trữ riêng, có thời điểm là đã lưu trữ |
| created_at | timestamptz | NOT NULL, DEFAULT now() | Thời điểm tạo |
| updated_at | timestamptz | NOT NULL, DEFAULT now(); ứng dụng cập nhật khi ghi | Lần đổi tên/lưu trữ/khôi phục |

Tên không UNIQUE: hai nhóm được cùng tên. Không có owner_id; muốn biết owner thì tìm membership role=owner. Chưa có version cho workspace ở yêu cầu MVP; thay đổi quyền/lưu trữ cần đồng bộ trên khóa dòng workspace. Project/task dùng version theo đặc tả ở phần sau.

### 6.5. memberships — thành viên và quyền

| Cột | Kiểu PostgreSQL | Quy tắc | Ý nghĩa |
|---|---|---|---|
| workspace_id | uuid | NOT NULL, FK workspaces(id), ON DELETE RESTRICT | Nhóm |
| user_id | uuid | NOT NULL, FK users(id), ON DELETE RESTRICT | Tài khoản |
| role | text | NOT NULL; CHECK IN ('owner','admin','member','viewer'); không default | Quyền ở nhóm này, backend chọn rõ |
| joined_at | timestamptz | NOT NULL, DEFAULT now() | Lúc tham gia |

PRIMARY KEY (workspace_id, user_id) vừa chống trùng thành viên vừa là định danh membership. Chưa cần membership id riêng. Xóa membership nghĩa là rời nhóm, không xóa user; vào lại tạo membership với joined_at mới.

Chọn text + CHECK thay PostgreSQL enum ở MVP để giữ danh sách role rõ trong migration và schema. Zod vẫn có enum tương ứng để kiểm request. Cả hai phải đồng bộ.

Index:

- PK (workspace_id, user_id): tra quyền một user trong nhóm, liệt kê thành viên theo workspace.
- Index (user_id, workspace_id): tra các workspace mà user tham gia, tránh chỉ có index bắt đầu bằng workspace_id.
- Partial UNIQUE (workspace_id) WHERE role = 'owner': mỗi workspace có tối đa một dòng owner. Không thêm index workspace_id đơn lẻ trùng tiền tố PK nếu chưa có lý do đo được.

RESTRICT được chọn vì MVP không hard delete workspace/user. Khi có yêu cầu xóa dữ liệu sẽ thiết kế quy trình và migration riêng, không mặc định CASCADE để mất dữ liệu công việc.

### 6.6. Đúng một owner: ràng buộc và nghiệp vụ cùng bảo vệ

SQL minh họa, chưa thực thi:

```sql
CREATE UNIQUE INDEX memberships_one_owner_per_workspace
ON memberships (workspace_id)
WHERE role = 'owner';
```

Index chỉ bảo đảm tối đa một owner, không cấm không có owner. Không thể dùng CHECK trên một membership để đếm toàn bộ membership khác.

Chọn cách giữ ít nhất một owner trong các luồng ứng dụng:

1. Tạo workspace và membership owner trong cùng transaction; thiếu một bước thì rollback.
2. Chuyển owner: BEGIN → khóa dòng workspace bằng SELECT ... FOR UPDATE → kiểm người gọi vẫn owner và người nhận còn membership → hạ owner cũ thành admin → nâng người nhận thành owner → kiểm còn đúng một owner → COMMIT.
3. Tạm có 0 owner giữa hai UPDATE bên trong transaction là được; các thay đổi chưa commit không hiển thị như trạng thái hoàn tất. Lỗi ở bước nào rollback toàn bộ.
4. Các thao tác thay membership/role, rời nhóm và đổi trạng thái workspace phải dùng cùng thứ tự khóa workspace trước rồi kiểm lại quyền. Không cho hạ/xóa owner qua endpoint đổi role/xóa member thông thường.
5. Nếu chuyển cho chính owner hiện tại, từ chối yêu cầu không thay đổi; API sẽ chốt mã lỗi ở phần hợp đồng.

Phạm vi bảo đảm: SQL hiện tại chặn 2 owner, còn điều kiện ít nhất 1 owner dựa vào transaction/luồng ghi ứng dụng. Ghi SQL thủ công có thể tạo workspace không owner; chưa có deferred constraint trigger bảo vệ tối thiểu ở DB. Không được tuyên bố constraint đơn lẻ bảo đảm đúng một owner trong mọi cách ghi. TRANSACTION.md quy định khóa, thứ tự, rollback và kịch bản cạnh tranh cần kiểm chứng trước triển khai.

### 6.7. Index theo cách truy vấn

| Cách truy vấn | Index ban đầu |
|---|---|
| Login theo email | users.email UNIQUE |
| Xác thực cookie | sessions.token_hash UNIQUE |
| Hủy/tìm phiên theo tài khoản | sessions(user_id) |
| Dọn phiên hết hạn | sessions(expires_at) |
| Tra membership/list thành viên nhóm | memberships PK(workspace_id, user_id) |
| Danh sách nhóm của tôi | memberships(user_id, workspace_id) |
| Tra owner và ngăn hai owner | Partial UNIQUE trên memberships.workspace_id với role owner |

Đây là index thiết kế ban đầu, chưa đo EXPLAIN hoặc tải thật. Index của project/task/lời mời sẽ bổ sung khi chốt query tương ứng.

### 6.8. Kịch bản cần kiểm chứng khi có database

- Tạo user thiếu/trùng email hoặc sai chuẩn hóa bị từ chối; không có password_hash trong response công khai.
- Tạo session cho user không tồn tại bị FK chặn; token gốc không trong DB; phiên hết hạn bị từ chối trước cả job dọn.
- Membership trùng cặp, role sai, user/workspace không tồn tại đều bị từ chối.
- Thêm owner thứ hai bị unique chặn; chuyển owner thất bại giữa chừng giữ owner cũ.
- Hai yêu cầu chuyển owner cạnh tranh: sau khóa phải kiểm lại quyền; không để owner cũ tiếp tục chuyển sau khi đã mất quyền.
- Rời/xóa/hạ role owner qua đường thông thường bị từ chối; thành viên cũ rời rồi tham gia lại không có membership trùng.
- SQL trực tiếp tạo workspace không owner cho thấy giới hạn tầng DB đã nêu, không được dùng test đó để giả định ứng dụng đã bảo vệ điều kiện tối thiểu.

Nguồn đối chiếu cơ chế PostgreSQL, không phải xác nhận schema đã chạy: [constraints](https://www.postgresql.org/docs/current/ddl-constraints.html), [partial indexes](https://www.postgresql.org/docs/current/indexes-partial.html), [date/time](https://www.postgresql.org/docs/current/datatype-datetime.html). Chưa chốt phiên bản PostgreSQL để cài; không mặc định đường dẫn current là lựa chọn phiên bản của dự án.

## 7. Phần 2B — projects, tasks và invitations

Thiết kế cơ sở để triển khai, chưa có DDL/Drizzle chạy thật. ID riêng dùng uuid do backend tạo; thời điểm dùng timestamptz, created_at/updated_at ban đầu DEFAULT now(). Các FK trong mục này dùng ON DELETE RESTRICT để không mất nội dung/lịch sử khi xóa vật lý. MVP chỉ lưu trữ.

### 7.1. projects — dự án

| Cột | Kiểu PostgreSQL | Quy tắc / ý nghĩa |
|---|---|---|
| id | uuid | PK, NOT NULL |
| workspace_id | uuid | NOT NULL, FK workspaces(id) |
| name | text | NOT NULL, CHECK char_length 1–100 và bằng btrim(name) |
| description | text | NOT NULL, DEFAULT '', CHECK char_length ≤ 2.000 |
| created_by | uuid | NOT NULL, FK users(id); backend lấy từ phiên |
| archived_at | timestamptz | NULL mặc định, thời điểm lưu trữ riêng |
| version | integer | NOT NULL, DEFAULT 1, CHECK > 0 |
| created_at | timestamptz | NOT NULL, DEFAULT now() |
| updated_at | timestamptz | NOT NULL, DEFAULT now(); ứng dụng đặt lại khi ghi |

- Thêm UNIQUE (id, workspace_id) làm đích của FK ghép từ tasks. Dù id đã là PK, cặp này giúp database kiểm task có đúng workspace của project.
- created_by trỏ tài khoản, không trỏ membership: tác giả rời nhóm vẫn giữ project. Lúc tạo vẫn kiểm actor là owner/admin của nhóm và nhóm hoạt động.
- Tên project được trùng. Không đổi workspace_id/created_by qua API. Sửa/lưu trữ/khôi phục kiểm version và tăng version.
- Index (workspace_id, created_at DESC, id DESC) WHERE archived_at IS NULL cho danh sách dự án hoạt động, thứ tự mặc định mới nhất trước, id phá hòa.
- UNIQUE (id, workspace_id) không thay index danh sách bắt đầu workspace_id. Danh sách lưu trữ ít dùng có thể lọc/sort dữ liệu của nhóm ở lab; chỉ thêm index riêng sau đo.

### 7.2. tasks — công việc

| Cột | Kiểu PostgreSQL | Quy tắc / ý nghĩa |
|---|---|---|
| id | uuid | PK, NOT NULL |
| workspace_id | uuid | NOT NULL; giữ phạm vi nhóm qua các FK ghép bên dưới |
| project_id | uuid | NOT NULL; cùng workspace_id trỏ project |
| title | text | NOT NULL, CHECK char_length 1–120 và bằng btrim(title) |
| description | text | NOT NULL, DEFAULT '', CHECK char_length ≤ 5.000 |
| status | text | NOT NULL, DEFAULT 'todo'; CHECK IN ('todo','in_progress','done') |
| created_by | uuid | NOT NULL, FK users(id) |
| assignee_user_id | uuid | NULL mặc định, chưa giao; khi có phải là member của cùng workspace |
| due_date | date | NULL mặc định, không đặt hạn; API giữ chuỗi YYYY-MM-DD |
| archived_at | timestamptz | NULL mặc định, thời điểm task được lưu trữ riêng |
| version | integer | NOT NULL, DEFAULT 1, CHECK > 0 |
| created_at | timestamptz | NOT NULL, DEFAULT now() |
| updated_at | timestamptz | NOT NULL, DEFAULT now(); đặt lại khi ghi |

Hai FK ghép quan trọng, SQL minh họa chưa thực thi:

```sql
FOREIGN KEY (project_id, workspace_id)
  REFERENCES projects (id, workspace_id) ON DELETE RESTRICT;

FOREIGN KEY (workspace_id, assignee_user_id)
  REFERENCES memberships (workspace_id, user_id)
  MATCH SIMPLE ON DELETE RESTRICT;
```

FK thứ nhất không cho task khai workspace A nhưng project thuộc B. FK thứ hai không cho assignee ngoài nhóm. MATCH SIMPLE cho phép bỏ kiểm cặp khi assignee NULL (workspace_id vẫn NOT NULL), nên task chưa giao là hợp lệ. Không dùng MATCH FULL ở đây vì nó không cho cặp một cột NULL, một cột có giá trị.

Không cần thêm FK workspace_id → workspaces vì project đã có FK tới workspace và task có FK ghép khớp project. Assignee tồn tại qua membership cũng đã trỏ user; không thêm FK assignee → users trùng mục đích.

Việc lưu workspace_id là dư thừa có kiểm soát: hỗ trợ scope/query và FK assignee cùng nhóm; FK project ghép là chốt chống lệch dữ liệu. Workspace thật phải lấy từ project đã xác minh; không chỉ chép body client.

### 7.3. Assignee, quyền và version khi gỡ thành viên

- FK membership chỉ chứng minh có tham gia nhóm, không chứng minh role khác viewer. Nghiệp vụ phải kiểm owner/admin/member và cha đang hoạt động.
- Gỡ member: bỏ assignee trên tất cả task của người đó trong workspace (kể cả task/project đã lưu trữ), tăng version và updated_at của các task thay đổi, sau đó xóa membership, cùng transaction.
- Hạ role thành viewer cũng bỏ assignee trong cùng transaction; FK không tự chặn viewer vì role không thuộc khóa FK.
- RESTRICT cố ý chặn DELETE membership nếu task còn được giao, buộc code bỏ assignee trước; không CASCADE xóa task.
- Bỏ assignee do thay thành viên là tác vụ giữ nhất quán, được áp dụng cả task lưu trữ; khác thao tác sửa nội dung task trực tiếp. Workspace lưu trữ vẫn cấm đổi role/xóa người khác nhưng cho người không owner tự rời theo đặc tả.
- Đổi assignee có thể race với gỡ member/hạ viewer. Các đường ghi phải phối hợp cùng khóa workspace, kiểm lại actor/assignee/cha sau khi lấy khóa; phần 3 chốt thứ tự và giới hạn khóa. FK đơn lẻ không đủ bảo vệ role.
- Tăng version khi bỏ assignee làm form cũ nhận 409 khi lưu tiếp, thay vì vô tình giao lại người đã mất quyền.
- Creator trỏ users, nên creator rời nhóm không buộc xóa task. Chưa có hard delete tài khoản.

### 7.4. Query và index cho task

Thứ tự mặc định: created_at DESC, id DESC. Page mặc định 1, tối đa 100000; limit mặc định 20, tối đa 100. Whitelist sort/filter và response meta đã chốt ở API.md mục 6; id phá hòa cùng chiều sort. Due date NULL hiển thị chưa đặt hạn, không tính quá hạn; sort hạn dùng NULLS LAST.

| Index | Query chính |
|---|---|
| (project_id, workspace_id) trên mọi task | FK project và tìm task theo project, gồm cả lưu trữ |
| (workspace_id, assignee_user_id) WHERE assignee_user_id IS NOT NULL | FK membership và bỏ assignee khi rời/hạ quyền, gồm cả lưu trữ |
| (workspace_id, project_id, created_at DESC, id DESC) WHERE archived_at IS NULL | Task list trong project đang hoạt động |
| (workspace_id, assignee_user_id, created_at DESC, id DESC) WHERE archived_at IS NULL AND assignee_user_id IS NOT NULL | Việc của tôi trong workspace |

Query việc của tôi phải loại cả project lưu trữ và workspace lưu trữ theo chế độ danh sách mặc định; chỉ kiểm task.archived_at IS NULL chưa đủ. Chế độ xem lưu trữ dùng điều kiện cha/con rõ trong API.

Chưa tạo index mọi tổ hợp status/title/due_date. Lọc status hoặc sort khác có thể lọc/sort tập dữ liệu của project ở lab. Tìm title chứa từ khóa bằng ILIKE có tham số và thoát ký tự wildcard; B-tree thông thường không được giả định tối ưu mẫu có % đầu. Full-text/trigram chỉ cân nhắc khi có số đo.

Các index có chồng lấn được giữ có lý do: index FK cần bao cả task lưu trữ; index partial phục vụ danh sách hoạt động và thứ tự. Không cam kết planner luôn dùng index, phải kiểm EXPLAIN trên dữ liệu thật.

### 7.5. invitations — lời mời

| Cột | Kiểu PostgreSQL | Quy tắc / ý nghĩa |
|---|---|---|
| id | uuid | PK, NOT NULL |
| workspace_id | uuid | NOT NULL, FK workspaces(id) |
| email | text | NOT NULL, CHECK độ dài 1–254, bằng lower(btrim(email)) |
| role | text | NOT NULL, CHECK IN ('admin','member','viewer'); không được mời owner |
| invited_by | uuid | NOT NULL, FK users(id); người gửi ở lúc tạo |
| token_hash | text | NOT NULL, UNIQUE, CHECK 64 ký tự hex thường |
| status | text | NOT NULL, DEFAULT 'pending'; CHECK IN ('pending','accepted','revoked','expired') |
| created_at | timestamptz | NOT NULL, DEFAULT now() |
| expires_at | timestamptz | NOT NULL, CHECK > created_at; ứng dụng đặt hạn 7 ngày |
| resolved_at | timestamptz | NULL khi pending, bắt buộc khi đã xử lý |
| accepted_by | uuid | NULL trừ status accepted; khi có FK users(id) |

CHECK nội bộ dòng:

- status pending khi và chỉ khi resolved_at NULL.
- status accepted khi và chỉ khi accepted_by NOT NULL; các trạng thái khác accepted_by NULL.
- resolved_at khi có phải ≥ created_at. Accepted phải có resolved_at < expires_at; ứng dụng kiểm hết hạn bằng thời điểm DB khi xử lý.

Không dùng FK email → users.email: lúc gửi lời mời người nhận có thể chưa đăng ký. Khi nhận kiểm tài khoản/email khớp và role người mời hiện tại; FK invited_by → users không tự bảo đảm người gửi còn trong nhóm.

Chỉ lưu hash token. Link/token gốc chỉ trả lúc tạo/mời lại cho người có quyền; danh sách lời mời không trả hash hoặc token. Tạo lại link bằng hành động mời lại, không đọc ngược hash.

### 7.6. Pending khác còn hiệu lực

Partial unique minh họa:

```sql
CREATE UNIQUE INDEX invitations_one_pending_per_email
ON invitations (workspace_id, email)
WHERE status = 'pending';
```

- Index giới hạn tối đa một dòng pending cho workspace/email, kể cả pending đã quá expires_at nhưng chưa được dọn.
- Còn nhận được phải đồng thời status=pending, expires_at lớn hơn thời điểm kiểm tra, nhóm hoạt động, email khớp, người mời còn quyền. Thời gian trôi không tự đổi status thành expired.
- Không đặt now() trong predicate unique. Mời lại phải khóa workspace, kết thúc pending cũ (expired nếu quá hạn, revoked nếu thay trước hạn), đặt resolved_at rồi INSERT token mới, cùng transaction.
- Mời lại thất bại phải rollback cả kết thúc lời mời cũ. Hai request mời lại/nhận cạnh tranh cần dùng cùng khóa; phần 3 chốt quy trình.
- Mời lại phải kiểm quyền trên cả role pending cũ: admin không được thay pending admin, kể cả role mới là member/viewer. List lời mời của admin cũng chỉ chứa member/viewer; xem hợp đồng API.
- Nhận thành công chuyển pending → accepted, ghi accepted_by/resolved_at và tạo membership trong cùng transaction; không chuyển role người đã là thành viên qua lời mời. Response khi đã tham gia chốt ở API.
- Link cũ bị từ chối sau mời lại hoặc consume; không đổi một token đã dùng về pending. Hủy/ghi nhận expired cũng đặt resolved_at, không tạo membership.
- Dọn expired có thể chạy sau; request xác minh phải từ chối ngay khi quá hạn. Không có job dọn ở giai đoạn tài liệu này.

Index bổ sung: (workspace_id, created_at DESC, id DESC) để quản lý lời mời theo nhóm; (expires_at) WHERE status='pending' để tìm hết hạn; UNIQUE token_hash phục vụ tra token. Không thêm index email đơn lẻ khi chưa có query cần nó.

### 7.7. Bảng trách nhiệm bảo vệ dữ liệu

| Điều kiện | Database | Nghiệp vụ/transaction |
|---|---|---|
| Task khớp workspace của project | FK ghép | Server xác định scope và kiểm quyền |
| Assignee còn membership cùng nhóm | FK ghép | Kiểm role, khóa khi giao/gỡ người |
| Tác giả rời nhóm, nội dung vẫn giữ | FK creator tới users, RESTRICT | Không hard delete user trong MVP |
| Dữ liệu vượt độ dài/status sai | NOT NULL/CHECK | Zod và lỗi field rõ |
| Version form không còn mới | Không chỉ CHECK version > 0 | UPDATE WHERE version + tăng version, xử lý 0 dòng |
| Không trùng lời mời pending | Partial UNIQUE | Mời lại kết thúc cũ + tạo mới nguyên tử |
| Token hết hạn/đã dùng/sai email | CHECK consistency/FK không đủ | Kiểm hạn/status/email/quyền và consume nguyên tử |
| Cha lưu trữ chặn sửa | FK không kiểm archived_at | Kiểm/khóa trạng thái cha |

### 7.8. Kịch bản kiểm chứng bổ sung khi có PostgreSQL

1. Project thuộc nhóm A nhưng task khai nhóm B bị FK chặn.
2. Assignee ngoài nhóm bị FK chặn; assignee NULL hợp lệ; viewer cùng nhóm bị nghiệp vụ từ chối.
3. DELETE membership đang có task được giao bị RESTRICT; đường rời nhóm đúng bỏ assignee/tăng version rồi xóa thành công, kể cả task lưu trữ.
4. Giao task cạnh tranh với hạ viewer/rời nhóm không để trạng thái cuối sai quyền; creator vẫn giữ.
5. Version cũ trả xung đột, task không bị ghi đè; due_date NULL hoặc quá khứ hợp lệ.
6. Partial unique chặn pending thứ hai; mời lại làm token cũ vô hiệu, lỗi giữa chừng rollback.
7. Pending quá hạn bị từ chối dù chưa đổi status; người nhận sai email hoặc người gửi mất quyền bị từ chối.
8. Hai request nhận cùng token chỉ tạo một membership; accepted_by/resolved_at không nửa vời; token không xuất hiện trong log/API list.
9. List task/việc của tôi loại cha lưu trữ đúng; search dùng tham số; các trang có thứ tự phá hòa.

Đây là kịch bản chưa chạy. Cơ chế đối chiếu từ [PostgreSQL constraints](https://www.postgresql.org/docs/current/ddl-constraints.html), [multicolumn indexes](https://www.postgresql.org/docs/current/indexes-multicolumn.html) và [partial indexes](https://www.postgresql.org/docs/current/indexes-partial.html). Migration/Drizzle và phiên bản triển khai sẽ được kiểm tra sau.
