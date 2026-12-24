#!/bin/sh
# Khôi phục một bản sao lưu vào hệ thống CÒN TRỐNG (máy mới hoặc volume mới), rồi đối chiếu tệp đính kèm.
# Không xóa hay ghi đè gì: nếu database hoặc thư mục tệp đã có dữ liệu thì dừng lại.
# Dùng: restore.sh <dấu-thời-gian>, ví dụ 20260101T000000Z (xem thư mục backups).
set -eu
stamp=${1:?cần dấu thời gian của bản sao lưu}
dump="/backups/db-$stamp.dump"
files="/backups/uploads-$stamp.tar.gz"

# Đọc thử cả hai gói trước khi ghi bất cứ thứ gì.
pg_restore -f /dev/null "$dump"
tar -tzf "$files" >/dev/null

tables=$(psql -At -d teamboard_prod -c "select count(*) from information_schema.tables where table_schema in ('public', 'drizzle')")
if [ "$tables" != "0" ]; then
  echo "Từ chối: database teamboard_prod đã có $tables bảng. Chỉ khôi phục vào database trống." >&2
  exit 1
fi
if [ -n "$(find /data/uploads -mindepth 1 -print -quit)" ]; then
  echo "Từ chối: thư mục tệp đính kèm đã có nội dung. Chỉ khôi phục vào volume trống." >&2
  exit 1
fi

pg_restore --exit-on-error --single-transaction -d teamboard_prod "$dump"
tar -C /data/uploads -xzf "$files"
# api chạy bằng người dùng node (1000).
chown -R 1000:1000 /data/uploads

for table in users workspaces memberships projects tasks task_comments task_attachments; do
  echo "  $table: $(psql -At -d teamboard_prod -c "select count(*) from $table")"
done

# Mỗi tệp đính kèm chưa xóa phải có trên đĩa, đúng kích thước.
psql -At -F ' ' -d teamboard_prod -c "select id, size_bytes from task_attachments where deleted_at is null" | {
  total=0
  bad=0
  while read -r id size; do
    total=$((total + 1))
    if [ ! -f "/data/uploads/$id" ] || [ "$(stat -c %s "/data/uploads/$id")" != "$size" ]; then
      echo "  THIẾU hoặc sai kích thước: $id" >&2
      bad=$((bad + 1))
    fi
  done
  echo "  tệp đính kèm khớp: $((total - bad))/$total"
  [ "$bad" -eq 0 ]
}
echo "Đã khôi phục bản $stamp."
