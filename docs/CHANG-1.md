# Chặng 1 — hiểu bộ đặc tả TeamBoard

Trạng thái: hoàn thành tài liệu chặng 1 ngày 2026-11-29 theo yêu cầu người học giao AI chuẩn bị toàn bộ. Chưa xây ứng dụng. Nguồn đặc tả chính là [THIET-KE.md](THIET-KE.md); file này giải thích cách đọc, không đặt thêm quy tắc khác.

## 1. Kết quả chặng 1

Trước khi code, mình đã trả lời: ai dùng, giải quyết việc gì, bản đầu làm gì, quyền ra sao, cần màn hình nào, hệ thống gồm gì, và khi nào biết tính năng đúng.

| Đầu ra | Nơi xem trong THIET-KE.md |
|---|---|
| Người dùng, thuật ngữ, phạm vi MVP và phần để sau | Mục 1–2 |
| Hành trình và 12 yêu cầu chức năng FR | Mục 3 |
| Quy tắc dữ liệu, thành viên, lưu trữ, xung đột | Mục 4 |
| Ma trận owner/admin/member/viewer | Mục 5 |
| Danh sách màn hình, URL và trạng thái giao diện | Mục 6 |
| 10 yêu cầu phi chức năng NFR và cách đo | Mục 7 |
| Sơ đồ triển khai, module, auth và luồng sửa task | Mục 8 |
| Bộ công cụ build/router/API/form/test đã được người học chốt | Mục 8.5 |
| 10 quyết định D và đánh đổi | Mục 9 |
| Kế hoạch chọn lọc code Notes API | Mục 10 |
| 14 kịch bản nghiệm thu AC | Mục 11 |
| Điều kiện hoàn thành và bàn giao chặng 2 | Mục 12 |

Các mã FR/NFR/D/AC giúp tra yêu cầu khi thiết kế endpoint và test, không phải tên hàm bắt buộc.

## 2. Đặc tả sản phẩm là lời hứa về hành vi

“Có quản lý task” còn quá chung. TeamBoard đã chọn: task thuộc project/nhóm cụ thể, có một hoặc không có assignee; viewer không sửa; người ngoài nhóm không xem; sửa bản cũ nhận xung đột.

Các câu đó dẫn tới công việc cụ thể ở cả ba phía:
- Frontend có form, bộ chọn người, trạng thái gửi, lỗi quyền và xung đột.
- Backend kiểm dữ liệu, phiên, quyền, trạng thái cha và version.
- Database giữ quan hệ, constraint và cập nhật nguyên tử.

Chặng 2 mới quyết định cột/index, request/response, đường API và transaction cụ thể.

## 3. Vì sao giới hạn MVP?

MVP là bản đầu dùng được từ đầu tới cuối: login → tạo nhóm → mời người → tạo dự án → giao việc → hoàn thành.

Đã đưa lời mời vào bản đầu để nhóm tự tham gia được, nhưng dùng copy link lab để chưa cần email service. Kanban kéo thả/file/realtime đến sau. Một danh sách task chạy đúng với quyền và lỗi thật đã là một luồng fullstack có giá trị.

Thứ tự chặng là kế hoạch học, không cấm đặt nền tảng sớm: kiểm quyền và chống CSRF phải có ngay khi API cookie đầu tiên xuất hiện; version có từ form sửa đầu tiên. Chặng 5/6/7 sẽ đào sâu thay vì trì hoãn bảo vệ cơ bản.

## 4. Quyền là dữ liệu của từng nhóm

Bạn có thể owner nhóm A, viewer nhóm B. Login chỉ xác định bạn là ai; membership/role mới xác định bạn được làm gì ở nhóm đang mở.

Ví dụ Chi là viewer: UI không hiện nút sửa nhưng API cũng phải từ chối nếu Chi tự gửi PATCH. Đó là lý do cần ma trận quyền trước khi code.

TeamBoard chọn mọi project trong cùng workspace dùng chung thành viên để giữ MVP dễ hiểu. Project riêng tư sẽ là yêu cầu mới, có ảnh hưởng cả truy vấn lẫn UI.

## 5. Những lỗi đã được nghĩ trước

### Hai người cùng sửa

An và Bình cùng mở task version 3. An lưu, server chuyển version 4. Bình lưu version 3 thì nhận 409, xem lại bản mới và quyết định sửa tiếp. Không âm thầm ghi đè. Giao diện cần giữ nội dung Bình đang gõ.

### Mất quyền khi đang mở trang

Bình bị xóa khỏi nhóm. Request tiếp theo không còn quyền; frontend bỏ cache nhóm và đưa về danh sách nhóm hợp lệ. Task đang giao Bình trở thành chưa giao, creator vẫn được giữ.

### Lưu trữ dự án

Lưu trữ là giữ dữ liệu nhưng ngừng thao tác. Project lưu trữ chặn sửa task bên trong. Khôi phục project không tự mở lại task đã được lưu trữ riêng trước đó.

## 6. Vì sao auth khác Notes API?

Notes API đã dạy JWT/access/refresh. Với TeamBoard là website trình duyệt và vẫn tra database mỗi request, mình chọn cookie phiên opaque để giảm số loại token đăng nhập phải quản lý.

“Opaque” nghĩa là chuỗi ngẫu nhiên, không chứa payload JWT; server tra hash trong DB để tìm phiên. HttpOnly ngăn JavaScript đọc cookie, nhưng cookie tự được trình duyệt gửi nên phải thiết kế CSRF. CSRF token trong header và kiểm Origin là một phần của thiết kế, không tự coi SameSite hoặc CORS là đủ.

Chặng 5 sẽ thực hành kỹ. Đây không phải kết luận JWT sai; lựa chọn phụ thuộc ứng dụng.

## 7. Yêu cầu ngoài chức năng dùng để làm gì?

Chức năng trả lời “làm được việc gì”. Yêu cầu phi chức năng trả lời “với quy mô nào, tốc độ nào, khôi phục thế nào”.

- p95 500 ms: mục tiêu ít nhất 95% request trong phép đo đã định nghĩa hoàn tất trong 500 ms; không phải mọi request.
- RPO 24 giờ: mức dữ liệu có thể mất mục tiêu khi phải khôi phục.
- RTO 60 phút: thời gian mục tiêu để phục hồi.
- Các mục tiêu này chưa được đo, không phải năng lực thực tế đã đạt.

Khi thực hành deploy và hiệu năng, mình dùng chúng để thử và ghi lại giới hạn thay vì nói chung “ứng dụng nhanh và an toàn”.

## 8. Vai trò các thành phần

Trình duyệt hiển thị và giữ trạng thái giao diện; proxy phục vụ frontend/HTTPS và chuyển API; backend thực hiện luật nghiệp vụ; PostgreSQL giữ dữ liệu và ràng buộc.

Chọn một backend chia module để dễ theo dõi request và transaction. Cache/worker/realtime chỉ thêm khi có tình huống cụ thể. Một thư viện mới cần giải quyết vấn đề có thật.

## 9. Cách dùng bộ tài liệu trong các buổi sau

Ví dụ làm tính năng giao task:
1. Đọc FR-09, quy tắc assignee và ma trận quyền.
2. Chặng 2 mô tả quan hệ, request/response và transaction.
3. Khi code nối UI → API → DB, xử lý lỗi và cache.
4. Kiểm AC-06/07/08, kể cả request ngoài giao diện.
5. Cập nhật tiến độ và ghi lại khác biệt nếu thiết kế cần thay đổi.

Không cần học thuộc toàn bộ đặc tả. Cần hiểu các quyết định chính, biết tra đúng mục, và phân biệt thiết kế với bằng chứng chạy thật.

## 10. Bước tiếp theo

Chặng 2: ERD và hợp đồng API, bắt đầu bằng users/session, workspace/membership, project/task và invitation. Dùng quy tắc chặng 1 để chọn khóa ngoại, unique/check, index và transaction. Chưa tự khởi tạo code ứng dụng chỉ vì đã hoàn thành tài liệu.
