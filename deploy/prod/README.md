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

## Cập nhật, xem log, sao lưu

- Cập nhật: `git pull` rồi chạy lại lệnh `up -d --build`.
- Log: `docker compose -f deploy/prod/compose.yml --env-file deploy/prod/.env logs -f api`
- Sao lưu database: `... exec db pg_dump -U teamboard_admin teamboard_prod > backup.sql`
- Tệp đính kèm nằm ở volume `teamboard-prod_uploads`, phải sao lưu riêng.
- Dừng: `... down`. **Không** thêm `-v` nếu muốn giữ dữ liệu.

## Giới hạn

Một máy, một bản api (giới hạn tần suất đếm trong RAM, tệp lưu trên đĩa). Chưa có sao lưu tự động, giám sát hay CI/CD.
