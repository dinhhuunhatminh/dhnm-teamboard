# Triển khai TeamBoard bằng Docker Compose và Caddy

```
Trình duyệt ──HTTPS──> Caddy (web) ──/api/*──> api (Node) ──> PostgreSQL (db)
                         └── còn lại: file tĩnh của React
```

Chỉ Caddy mở cổng ra ngoài. `api` và `db` chỉ nằm trong mạng nội bộ của compose.

## Chạy lần đầu (từ thư mục `teamboard`)

1. Sao chép `deploy/prod/.env.example` thành `deploy/prod/.env`, điền hai mật khẩu ngẫu nhiên (chỉ chữ và số).
2. `docker compose -f deploy/prod/compose.yml --env-file deploy/prod/.env up -d --build`
   (Windows báo `additional privileges requested` thì đặt biến `COMPOSE_BAKE=false` trước lệnh.)
3. Mở `https://localhost:8443`. Chứng chỉ của localhost do Caddy tự ký nên trình duyệt cảnh báo, chọn tiếp tục.
4. Kiểm nhanh: `node deploy/prod/smoke.mjs https://localhost:8443` (tạo một tài khoản và dữ liệu giả).

Thứ tự khởi động: `db` khỏe → `migrate` chạy xong → `api` khỏe → `web`. Server không tự migrate lúc khởi động.

## Đưa lên máy chủ thật

Trong `.env` đổi `SITE_ADDRESS` thành tên miền (DNS đã trỏ về máy), `PUBLIC_ORIGIN=https://<tên miền>`,
`HTTP_PORT=80`, `HTTPS_PORT=443`. Caddy tự xin chứng chỉ công khai. `PUBLIC_ORIGIN` phải đúng từng ký tự với địa chỉ
người dùng gõ, nếu sai mọi thao tác ghi bị từ chối (`ORIGIN_NOT_ALLOWED`). Dùng IP nội bộ thì đặt cả hai biến theo IP
và chấp nhận chứng chỉ tự ký.

## Cập nhật, xem log

- Cập nhật: `git pull` rồi chạy lại lệnh `up -d --build`.
- Log: `docker compose -f deploy/prod/compose.yml --env-file deploy/prod/.env logs -f api`
- Dừng: `... down`. **Không** thêm `-v` nếu muốn giữ dữ liệu.

## Sao lưu và khôi phục

Dịch vụ `backup` tự tạo bản sao mỗi 24 giờ (`BACKUP_INTERVAL_HOURS`). Mỗi bản gồm `db-<thời gian>.dump` và
`uploads-<thời gian>.tar.gz` trong `deploy/prod/backups/`. Mặc định giữ mọi bản; muốn tự xóa bản cũ thì đặt
`BACKUP_KEEP` thành số bản cần giữ.

Sao lưu ngay (trong Git Bash trên Windows thêm `MSYS_NO_PATHCONV=1` trước lệnh):

```
docker compose -f deploy/prod/compose.yml --env-file deploy/prod/.env exec backup sh /scripts/backup.sh once
```

Khôi phục chỉ chạy trên hệ thống còn trống (máy mới, hoặc tên project mới để diễn tập), nên không thể ghi đè nhầm dữ
liệu đang dùng. `-p teamboard-drill` tạo một bộ volume riêng:

```
docker compose -p teamboard-drill -f deploy/prod/compose.yml --env-file deploy/prod/.env run restore <thời gian>
docker compose -p teamboard-drill -f deploy/prod/compose.yml --env-file deploy/prod/.env stop
```

Diễn tập xong, container và volume của `teamboard-drill` vẫn còn; xóa khi bạn muốn.

Bản sao nằm **cùng máy** với dữ liệu: hỏng ổ đĩa là mất cả hai. Triển khai thật cần chép thư mục `backups` sang nơi
khác và bảo vệ nó, vì trong đó có email và hash mật khẩu.

## Giới hạn

Một máy, một bản api (giới hạn tần suất đếm trong RAM, tệp lưu trên đĩa). Chưa có sao lưu ra máy khác, giám sát hay tự động triển khai.
