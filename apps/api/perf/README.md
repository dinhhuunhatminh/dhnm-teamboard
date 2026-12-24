# Đo hiệu năng API

## Cách chạy lại

Cần một database trống tên bắt đầu bằng `teamboard_perf`, đã migrate (chạy từ `apps/api`, container dev đang bật):

```
docker exec teamboard-dev-db createdb -U teamboard_admin -O teamboard_app teamboard_perf3
# đặt DATABASE_URL trỏ vào teamboard_perf3 rồi: npx tsx src/db/migrate-cli.ts
docker exec -i teamboard-dev-db psql -q -U teamboard_app -d teamboard_perf3 < perf/seed.sql
PERF_DB=teamboard_perf3 npx tsx perf/measure.ts
```

(Git Bash trên Windows: đặt `MSYS_NO_PATHCONV=1` trước các lệnh `docker`.)

`seed.sql` sinh 20 nhóm, 145 dự án, 100.000 việc, 200.000 bình luận, 500.000 dòng nhật ký, 100.000 thông báo; một nửa số
việc nằm trong một nhóm. `measure.ts` gọi mỗi API 40 lần, lần lượt từng yêu cầu.

## Kết quả ngày 2026-12-24 (p50, ms)

| API | Trước | Sau |
|---|---|---|
| Tìm theo tiêu đề | 97,3 | 5,6 |
| Nhật ký nhóm | 80,0 | 19,4 |
| Thông báo | 18,1 | 9,6 |
| Việc của dự án, trang 1 | 10,2 | 6,7 |
| Việc của cả nhóm, trang 1 | 40,7 | 33,6 |
| Sắp theo hạn / theo lần sửa | 37,7 / 38,9 | 30,5 / 31,2 |

## Hai nguyên nhân đã sửa

1. **Index có mà không dùng.** Index tạo `DESC NULLS LAST`, câu truy vấn viết `ORDER BY x DESC` (mặc định
   `NULLS FIRST`). Thứ tự không khớp nên PostgreSQL đọc hết rồi sắp xếp. Sửa trong `src/db/order.ts`.
2. **`ILIKE '%...%'` không dùng được index thường.** Thêm index GIN `pg_trgm` (migration 0012). Đổi lại, ghi tiêu đề
   chậm hơn một chút và từ khóa dưới 3 ký tự vẫn phải quét.

## Còn lại và giới hạn của phép đo

- Phần lớn thời gian còn lại của danh sách là đếm tổng số dòng (`count(*)`) để hiện số trang. Muốn nhanh hơn phải đổi
  giao diện sang "tải thêm" hoặc đếm gần đúng.
- Đây là thời gian phản hồi khi chỉ có một người gọi, trên một máy, với dữ liệu sinh đều. Chưa phải thử tải nhiều người
  cùng lúc.
