# TeamBoard

Web quản lý dự án và công việc theo nhóm. Mỗi nhóm có thành viên riêng, bên trong là các dự án và công việc.

## Chức năng

- Đăng ký, đăng nhập, đổi mật khẩu, đăng xuất mọi thiết bị.
- Nhóm với 4 vai trò: chủ sở hữu, quản trị viên, thành viên, người xem. Mời thành viên bằng liên kết.
- Dự án và công việc: giao người, trạng thái, hạn, tìm kiếm, lọc, bảng Kanban.
- Bình luận, tệp đính kèm, thông báo, nhật ký hoạt động, tổng quan nhóm.

## Công nghệ

| Phần | Dùng gì |
|---|---|
| Giao diện | React, TypeScript, Vite, Tailwind, shadcn/ui, TanStack Query |
| Máy chủ | Node.js, Express, Zod |
| Dữ liệu | PostgreSQL, Drizzle |
| Kiểm thử | Vitest, Testing Library, Playwright |
| Triển khai | Docker Compose, Caddy |

## Cấu trúc thư mục

```
apps/web            giao diện
apps/api            máy chủ API và migration
packages/contracts  kiểu và schema dùng chung cho hai bên
tests/e2e           kiểm thử trên trình duyệt thật
deploy              cấu hình chạy thật và database phát triển
docs                tài liệu thiết kế
```

## Chạy trên máy để phát triển

Cần Node.js 24 và Docker.

1. Sao chép `apps/api/.env.example` thành `apps/api/.env`, thay các chỗ `DOI_MAT_KHAU` bằng mật khẩu của bạn.
2. Chạy lần lượt:

```bash
npm ci
docker compose -f compose.dev.yml --env-file apps/api/.env up -d
npm run db:migrate --workspace=@teamboard/api
```

3. Mở hai cửa sổ dòng lệnh, chạy `npm run dev:api` và `npm run dev:web`, rồi vào http://127.0.0.1:5173.

## Kiểm thử

```bash
npm run test:web      # giao diện
npm run test:api      # máy chủ, cần database ở trên đang chạy
npx playwright install chromium
npm run test:e2e      # trình duyệt thật, dùng database riêng
```

Mỗi lần đẩy code lên `main`, GitHub Actions tự chạy các bước này.

## Chạy bản triển khai

Xem [deploy/prod/README.md](deploy/prod/README.md), gồm cả sao lưu và khôi phục.

## Tài liệu

- [Đặc tả và thiết kế](docs/THIET-KE.md)
- [Hợp đồng API](docs/API.md)
- [Dữ liệu](docs/DU-LIEU.md)
- [Transaction, phiên đăng nhập và CSRF](docs/TRANSACTION.md)
- [Các tính năng mở rộng](docs/MO-RONG.md)
- [Đo hiệu năng](apps/api/perf/README.md)

## Giới hạn

- Chưa gửi email: không có quên mật khẩu, không xác minh email, liên kết mời phải tự gửi.
- Chưa cập nhật tức thì giữa các người dùng; tải lại trang để thấy thay đổi.
- Chạy trên một máy chủ.
