# Phần 5 — seed, migration và kế hoạch kiểm chứng

Thiết kế v0.1 — 2026-11-30. Đọc cùng [DU-LIEU.md](DU-LIEU.md), [TRANSACTION.md](TRANSACTION.md) và [API.md](API.md).

**Đây là kế hoạch để triển khai**, chưa có schema Drizzle, migration, seed script hoặc test chạy được. Tên lệnh trong tài liệu là dự kiến để viết vào package.json khi khởi tạo, không phải hướng dẫn chạy ngay. Không thay đổi database/code Notes API.

## 1. Phân biệt ba việc

| Việc | Thay đổi gì? | Ví dụ |
|---|---|---|
| Migration | Cấu trúc hoặc dữ liệu bắt buộc khi nâng phiên bản | Tạo bảng tasks, thêm constraint/index, backfill cột mới |
| Seed | Thêm dữ liệu mẫu có chủ đích | Tạo nhóm demo, thành viên và task để học |
| Test | Thực hiện hành động và kiểm kết quả | Viewer sửa task phải 403, chuyển owner lỗi phải rollback |

Migration thành công không có nghĩa nghiệp vụ đúng. Seed có dữ liệu không chứng minh test đã bảo vệ dữ liệu. Test xanh cũng chỉ chứng minh các kịch bản và môi trường đã chạy, không chứng minh mọi trường hợp.

## 2. Môi trường và đích database

| Mục đích | Database dự kiến | Biến / nguyên tắc |
|---|---|---|
| Dev cá nhân | teamboard_dev | DATABASE_URL, dữ liệu tự học |
| Lab demo seed | teamboard_demo | SEED_DATABASE_URL riêng, không mặc định rơi về DATABASE_URL |
| Integration SQL/API | teamboard_integration_test | TEST_DATABASE_URL, riêng khỏi dev/demo |
| Migration regression | teamboard_migration_test | MIGRATION_TEST_DATABASE_URL, dựng phiên bản cũ để nâng cấp |
| E2E browser | teamboard_e2e_test | E2E_DATABASE_URL, backend test trỏ chính xác tới DB này |
| Đo tải sau này | teamboard_load_test | LOAD_TEST_DATABASE_URL, chỉ tạo khi tới chặng 10 |
| Restore thử | teamboard_restore_test | RESTORE_DATABASE_URL riêng, không ghi đè DB nguồn |

Tên DB là một lớp bảo vệ, không phải bằng chứng duy nhất. Test/seed phải xác minh host, port, database thực qua current_database()/địa chỉ kết nối, role và loại môi trường cho phép; không log chuỗi kết nối có mật khẩu. Không dùng database Notes API hoặc volume Notes API làm đích.

- Database test phải có tên kết thúc _test và bắt đầu teamboard_; seed chỉ được phép teamboard_demo, NODE_ENV khác production và bật cờ tường minh ALLOW_DEMO_SEED=true.
- Lệnh destructive (reset test/restore/dọn dữ liệu) không fallback sang DATABASE_URL. Dùng tài khoản test chỉ có quyền trong môi trường test; không đưa credentials production vào test runner.
- Integration/migration/E2E không dùng chung DB khi chạy song song. Trong một suite, reset dữ liệu phải được tuần tự hóa hoặc mỗi worker có DB riêng với tên đã kiểm; không để test này TRUNCATE dữ liệu test kia.
- Lệnh reset chỉ được xây cho DB thử đã kiểm đích. Không có db:reset mặc định cho dev/lab triển khai.
- Bí mật đặt ngoài Git trong .env đã gitignore; .env.example chỉ liệt kê biến và giá trị mẫu không dùng được. Schema, migration SQL, metadata sinh bởi Drizzle, seed source và test source đưa vào Git; dump, cookie, mailbox, token và dữ liệu chạy thử không đưa vào Git.

## 3. Bộ seed nhỏ để học giao diện và quyền

### 3.1. Sáu tài khoản giả, ba nhóm

Email dùng example.com; tên dưới là nhãn fixture, chưa thêm cột displayName vào users.

| Nhãn | Email | Membership |
|---|---|---|
| An | an@example.com | Nhóm Web owner; Nhóm Học viewer |
| Bình | binh@example.com | Nhóm Web admin; Nhóm Học owner |
| Chi | chi@example.com | Nhóm Web member |
| Dũng | dung@example.com | Nhóm Web viewer |
| Giang | giang@example.com | Nhóm Học member |
| Hà | ha@example.com | Nhóm Riêng owner |

Tổng: 6 users, 3 workspaces, 8 memberships; mỗi workspace đúng một owner. Hà là đối chứng hoàn toàn ngoài Nhóm Web/Học. An có hai quyền khác nhau để phát hiện lỗi role toàn ứng dụng. Không gán task cho viewer.

### 3.2. Dự án và công việc

| Project | Workspace | Trạng thái | Task mẫu |
|---|---|---|---|
| Website bán sách | Nhóm Web | Hoạt động | 8 task: 6 hoạt động, 2 lưu trữ riêng |
| Website cũ | Nhóm Web | Lưu trữ | 2 task chưa lưu trữ riêng nhưng effectiveArchived=true |
| Bài tập cuối khóa | Nhóm Học | Hoạt động | 2 task hoạt động |

Tổng 3 projects, 12 tasks; Nhóm Riêng không có project để xem empty state. Bộ task có đủ todo/in_progress/done, chưa giao/giao writer, dueDate NULL/quá khứ/tương lai; title trùng để kiểm phá hòa; title chứa %, _, dấu tiếng Việt và emoji để kiểm search/độ dài/hiển thị. Không đưa HTML thô vào DOM chỉ để demo; fixture XSS được test có kiểm soát ở suite riêng.

Mốc thời gian fixture được truyền rõ khi tạo test; dev seed dùng một mốc seed hiện tại và các ngày tương đối. Test không phụ thuộc ngày máy chạy, locale hoặc sự trùng timestamp ngẫu nhiên để đoán thứ tự.

### 3.3. Lời mời và phiên

- Demo seed thông thường không tạo session hoặc link mời/token gốc: người dùng login/mời qua API để quan sát luồng thật.
- Fixture test tạo riêng pending hợp lệ, pending quá hạn, revoked, accepted và expired cho từng test, kèm tài khoản chưa là member của nhóm đích. Token gốc giữ trong bộ nhớ test và chỉ lưu hash ở DB; không hardcode token thật vào Git hoặc log.
- Lời mời accepted đi cùng membership hợp lệ, resolvedAt/acceptedBy đúng; để kiểm duplicate pending hoặc FK sai, dùng test chèn sai có assert lỗi, không giữ seed cơ sở ở trạng thái hỏng.
- Phiên/CSRF test sinh ngẫu nhiên riêng; mật khẩu được băm bằng cùng cơ chế ứng dụng. Credential cố định của test chỉ trong môi trường cô lập; seed demo lấy SEED_PASSWORD từ cấu hình local, kiểm 8–128 ký tự, không in ra log và không thay bằng mật khẩu Notes API.

## 4. Cách chạy seed dự kiến

1. Kiểm môi trường/DB đích đã cho phép, migration đã được áp dụng.
2. Băm mật khẩu trước transaction; kiểm toàn bộ khóa fixture không xung đột dữ liệu khác.
3. Dùng UUID fixture cố định hợp lệ trong source để xác định từng dòng; insert theo thứ tự users → workspaces+owner/memberships → projects → tasks. Workspaces và owner cùng transaction.
4. Seed bộ demo nhỏ trong một transaction; thất bại thì rollback, không để bộ dữ liệu nửa vời.
5. Chạy lại seed mặc định chỉ no-op nếu dữ liệu fixture hiện có khớp cấu trúc/quyền/giá trị seed kỳ vọng; dữ liệu thiếu hoặc đã được người dùng sửa thì báo rõ khác biệt và dừng. Lưu mốc thời gian/phiên bản fixture bằng manifest local ngoài Git để không tính lại dueDate theo ngày chạy mới; kiểm mật khẩu bằng verify hash, không so hash mới có salt ngẫu nhiên. Không dùng upsert để âm thầm reset password/role hoặc ghi đè việc người dùng sửa.
6. Muốn demo về ban đầu dùng quy trình reset riêng của teamboard_demo đã xác minh, do người học chủ động chạy; không tự reset khi seed xung đột.

Không COPY mọi dữ liệu từ Notes API; seed không phải bước triển khai production. Test factory có thể gọi SQL trực tiếp để setup nhanh nhưng không thay test luồng HTTP hoặc làm sai invariant nền. Tài liệu phải ghi rõ seed theo schema phiên bản nào.

## 5. Migration: từ schema tới database

### 5.1. Quy trình được chọn

Codebase-first với Drizzle: schema TypeScript → generate migration SQL → review SQL/metadata → migrate một lần → kiểm schema/dữ liệu → mới chạy ứng dụng tương thích. Cách tiếp cận này theo cơ chế [Drizzle migrations](https://orm.drizzle.team/docs/migrations); API/lệnh cụ thể và cấu trúc metadata phải đối chiếu phiên bản được cài khi khởi tạo.

Tên script dự kiến, chưa chạy được:

| Script dự kiến | Trách nhiệm |
|---|---|
| db:generate | Sinh migration từ schema, chưa áp dụng DB |
| db:migrate | Chạy migration PostgreSQL bằng bước riêng, thoát khi xong |
| db:seed:demo | Seed đúng teamboard_demo sau kiểm đích |
| test:integration | Test repository/transaction/API với DB thử |
| test:migration | Tạo schema cũ, nâng cấp và kiểm dữ liệu |
| test:e2e | Browser với backend/frontend/DB thử riêng |

Server không tự migrate ở mỗi replica. Local/lab/CI dùng một migrator; deploy khóa lượt phát hành để không có hai job migrate đồng thời. Không thay quy trình bằng drizzle-kit push lên DB đang giữ dữ liệu cần bảo toàn. Chưa tạo package.json hoặc những script này.

### 5.2. Thứ tự tạo bảng và index

Toàn MVP cần bảy bảng, tạo theo phụ thuộc: users → sessions → workspaces → memberships → projects → tasks → invitations. Có thể chia thành nhiều migration theo module triển khai, không bắt buộc tạo cả bảy ở migration đầu. Metadata migration do công cụ quản lý, không tính là bảng nghiệp vụ thứ tám. Generator có thể sắp xếp FK/index riêng, nhưng phải đọc kết quả.

Trước áp dụng cần kiểm:

- PK/NOT NULL/unique/check và FK đúng như DU-LIEU.md, đặc biệt hai FK ghép task và MATCH SIMPLE cho assignee NULL.
- Partial unique owner/pending invitation, role không default sai, version >0, date/timestamptz đúng mục đích.
- ON DELETE CASCADE chỉ ở session theo thiết kế; không vô tình CASCADE task khi xóa member/user/project.
- Index query và index bảo vệ constraint không bị thiếu hoặc tạo trùng không có lý do.
- SQL có DROP, đổi type, SET NOT NULL hoặc data backfill thì phải trả lời dữ liệu cũ đi đâu. Generator không hiểu đầy đủ ý định nghiệp vụ.
- Nội dung token/password gốc không vào migration; CSRF token phiên khác credential hash theo phần 3.

Commit cả schema và file SQL/metadata sinh ra. Không sửa migration đã được áp dụng để “chữa” lịch sử; thêm migration mới. DB cần một sổ migration nhất quán, không đánh dấu đã migrate bằng tay chỉ để server khởi động.

### 5.3. Giới hạn transaction của migration

Với các bước DDL MVP chạy được trong transaction, migrator cần bảo đảm lỗi không ghi nhận migration hoàn tất một nửa. Phải kiểm thực tế cơ chế driver/migrator phiên bản đang dùng bằng migration có hai statement, statement sau cố tình lỗi.

Không kết luận mọi lệnh PostgreSQL đều rollback giống nhau. Ví dụ thay đổi cần chạy ngoài transaction như CREATE INDEX CONCURRENTLY phải có kế hoạch riêng khi thực sự cần; MVP không dùng lệnh đó. Không chạy migration lỗi lặp vô hạn trong server restart loop.

## 6. Thử nâng cấp khi đã có dữ liệu cũ

Không dùng dữ liệu Notes API làm “phiên bản cũ” của TeamBoard. Dữ liệu cũ ở đây là dữ liệu TeamBoard được tạo bằng migration trước đó.

Khi đã có tập migration MVP nền (gọi tắt M1), dùng một bài lab riêng, không thêm tính năng giả vào lịch sử migration chính:

1. DB teamboard_migration_test trống, áp dụng M1 và tạo bộ fixture nền nhỏ.
2. Tạo M2 thử trong thư mục fixture test riêng: thêm cột nullable/default phù hợp (ví dụ test-only migration_probe text NOT NULL DEFAULT ''). Không thay schema ứng dụng chính chỉ để demo.
3. Áp dụng M2 thử, kiểm row counts, id, title, password hash, role, liên kết cha/assignee, cờ archive, version và giá trị default mới đều đúng.
4. Chạy migrate lại: không áp dụng lần hai, dữ liệu không đổi. Kiểm sổ migration phản ánh đúng lần áp dụng, không đếm cứng “luôn chỉ có một migration”.
5. Fixture migration lỗi: statement đầu thêm cột thử, statement sau tham chiếu bảng không có; kiểm rollback cấu trúc/dữ liệu và sổ không ghi thành công. Dùng DB mới cho fixture này, không để lỗi từ test trước nhiễm test sau.
6. Giữ fixture và test trong source để chạy lại; không copy migration thử vào thư mục migrate production. Khi có thay đổi schema thật, thêm test nâng từ migration thật trước sang mới.

Nếu sau này cần cột NOT NULL mà bảng đã có dữ liệu, thiết kế theo bước thêm tương thích → backfill hợp lệ → kiểm dữ liệu → thêm ràng buộc → bỏ cách cũ ở đợt sau nếu cần. Mặc định không xóa bảng/tạo lại để “migrate”.

## 7. Backup, restore và rollback ở lab

Trước migration trên DB giữ dữ liệu cần giữ: xác định tên DB/schema/image hiện tại, tạo backup ra nơi ngoài container rồi kiểm file/exit code. Lab triển khai cho phép ngừng ghi theo chặng 1 để đơn giản hóa quy trình; không suy ra backup nhất thiết luôn phải dừng DB.

- PostgreSQL pg_dump -Fc tạo dump dạng custom; pg_restore dùng để kiểm/khôi phục archive. Đối chiếu phiên bản client/server khi triển khai, không dán mật khẩu vào lệnh hoặc log.
- Restore thử vào teamboard_restore_test đã kiểm đích, dùng kết nối DB đích rõ ràng; không dùng tùy chọn tạo lại DB theo tên nguồn trong dump hoặc restore --clean vào DB đang phục vụ.
- Kiểm restore thành công bằng dữ liệu/constraint/owner/membership/task và khi có code thì login/đọc task, không chỉ thấy “file backup tồn tại”.
- Đổi image về code cũ không tự undo migration. Chỉ rollback code nếu schema còn tương thích; restore backup có thể bỏ mất dữ liệu phát sinh sau lúc backup.
- Dump chứa password hash, session credential hash và CSRF token, vẫn là dữ liệu nhạy cảm. Giữ ngoài Git, giới hạn quyền và retention theo NFR; khi dùng restore làm môi trường demo phải cô lập network và hủy các phiên được khôi phục trước khi mở truy cập thông thường.

Nguồn cơ chế: [PostgreSQL pg_dump](https://www.postgresql.org/docs/current/app-pgdump.html), [pg_restore](https://www.postgresql.org/docs/current/app-pgrestore.html). Chính sách retention/RPO/RTO là mục tiêu TeamBoard, chưa đo hoặc thực hiện.

## 8. Ma trận kiểm chứng khi có code

Các kiểm tra dưới đây đều ở trạng thái **chưa chạy**. Thêm test theo từng luồng triển khai, không đợi đến chặng 11 mới kiểm quyền/transaction.

| Mã | Phạm vi | Đối chiếu | Bằng chứng cần lưu |
|---|---|---|---|
| V-01 | DB trống migrate đủ bảng/constraint/index; migrate lại no-op | DU-LIEU mục 6–7 | Command/exit, catalog assertion, sổ migration |
| V-02 | Nâng cấp dữ liệu cũ và rollback migration lỗi | Mục 6 tài liệu này | Test trước/sau, dữ liệu và schema giữ nguyên khi lỗi |
| V-03 | Seed đúng 6 user/3 nhóm/8 membership/3 project/12 task; chạy lại không ghi đè | Mục 3–4 | Row/role counts và test dữ liệu bị sửa thì seed dừng |
| V-04 | Reject FK sai, role/status sai, duplicate email/member/owner/pending | DU-LIEU, AC-02–08 | Integration assert mã lỗi, DB không có dữ liệu nửa vời |
| V-05 | Chuyển owner, member/assignee, archive, invitation cạnh tranh/rollback | TX-01–10 | Hai connection, barrier và trạng thái cuối; timeout hữu hạn |
| V-06 | Phiên, cookie, CSRF/Origin, CORS, nhiều tab | AUTH-01–06, AC-01/12 | PostgreSQL + Playwright, đối chứng request hợp lệ |
| V-07 | Cả 34 method/path đúng request/response/status/quyền | API.md, FR-01–12 | HTTP contract test + response schema không lộ secret |
| V-08 | List/query/page/null/date/Unicode, scope và version | AC-07/09/10/11, API mục 5–6 | Expected items/meta, giữ form và mã lỗi đúng |
| V-09 | UI loading/empty/error/success, cache đổi nhóm, keyboard/mobile | AC-11/13 | Component và E2E trên 360px/1280px |
| V-10 | Không log password/cookie/token/CSRF/query; lỗi không lộ SQL | NFR-04/09 | Log capture có đối chứng, error envelope |
| V-11 | Restore riêng và smoke test lab | AC-14, NFR-06–08 | DB đích riêng, số liệu/thời gian, kiểm chức năng |
| V-12 | Tải/EXPLAIN/readiness và tài nguyên | AC-14, NFR-01–03/10 | Cấu hình máy, tập tải, p95, query plans; làm chặng 10/12 |

Nhiều mã V cần cùng test hỗ trợ, không viết một test chỉ để đếm đủ mã. TX/AUTH/AC là tiêu chí, không phải test đã tồn tại. Kiểm thất bại phải mô tả dữ liệu/điều kiện, không chỉ “CI đỏ”.

## 9. Bộ dữ liệu lớn để đo sau này

Tách load seed khỏi demo nhỏ và test chức năng: 20 users, 5 workspace, mỗi nhóm tối đa 20 membership, 10 projects/nhóm, 1.000 tasks/project, tức 50 projects và 50.000 tasks cho kịch bản đầy đủ. Đây là quy mô NFR, không phải quota cứng sản phẩm.

Chỉ tạo vào teamboard_load_test khi tới bài hiệu năng; không sinh 50.000 dòng trong mỗi test hoặc mỗi lần mở trang. Tạo dữ liệu theo batch/transaction hợp lý, ghi seed/random seed của generator, distribution role/status/assignee/archive và cấu hình máy. Không kết luận index nhanh chỉ từ dữ liệu trống hoặc một lần request.

## 10. Thứ tự triển khai và điều kiện nghiệm thu

### Sau tài liệu, khi bắt đầu code

1. Khởi tạo apps/web, apps/api, packages/contracts theo stack đã chốt, kiểm phiên bản tương thích và ghi script thực tế.
2. Tạo PostgreSQL dev/test riêng, config fail fast và .env.example; schema/migration chỉ tạo bảng khi tới module cần dùng.
3. Dựng auth/session/CSRF cơ bản cùng luồng đầu; sau đó workspace/membership rồi project/task/lời mời. Bảy bảng đã thiết kế không bắt buộc tạo hết trước màn hình đầu tiên.
4. Mỗi luồng có UI, API, migration và test liên quan; backend có thể được dựng cùng chặng frontend để không làm giao diện thành công giả. Chặng 5/6/7 đào sâu auth/quyền/concurrency đã đặt nền, không trì hoãn bảo vệ cơ bản tới đó.
5. Chạy checks đúng phần vừa làm, lưu kết quả thực tế trong TIEN-DO; CI và deploy đầy đủ đến chặng tương ứng.

### Hai mức nghiệm thu chặng 2

| Mức | Điều kiện | Trạng thái hiện tại |
|---|---|---|
| Thiết kế | ERD/cột/constraint/index, transaction/auth, API, seed/migration và ma trận kiểm chứng có thể dùng để triển khai | Đã soạn và rà ở mức tài liệu |
| Thực hành | Có schema/migration/seed chạy được; test nâng dữ liệu cũ, membership không trùng, không truy cập chéo nhóm, rollback/cạnh tranh và SQL thực tế | Chưa thực hiện, phải kiểm khi dựng các luồng tương ứng |

Vì lộ trình gốc yêu cầu thực hành migration/seed và kiểm chứng dữ liệu, **không đánh dấu toàn chặng 2 [x] chỉ vì đủ tài liệu**. Giữ [~], ghi “thiết kế xong, thực hành còn chờ code”. Có thể tiến sang chặng 3 dựng frontend và backend nền tảng theo luồng; những yêu cầu thực hành chặng 2 vẫn là việc phải hoàn thành, không bị bỏ qua.

### Checklist bàn giao thiết kế

- [x] Nguồn hành vi và quyền rõ: THIET-KE.md.
- [x] Bảy bảng có ERD và từ điển cột/index: DU-LIEU.md.
- [x] Có quy tắc transaction/khóa, version, session/CSRF và giới hạn: TRANSACTION.md.
- [x] Có 34 method/path cùng DTO/lỗi/query, truy vết FR: API.md.
- [x] Có seed nhỏ/lớn tách biệt, đích DB, migration, dữ liệu cũ và kiểm chứng: tài liệu này.
- [ ] Phiên bản dependency và lệnh npm thực tế được chốt/cài.
- [ ] Schema/migration/seed/test thực thi và kết quả thật được ghi nhận.

Không có quyết định còn thiếu ngăn bắt đầu khởi tạo. Việc kiểm tích hợp phiên bản, SQL sinh ra, concurrency và browser là công việc triển khai phải tiếp tục, không phải bằng chứng đã có ở cuối thiết kế.
