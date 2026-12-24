#!/bin/sh
# Sao lưu database và tệp đính kèm vào /backups. Chạy lặp trong dịch vụ "backup"; "backup.sh once" tạo ngay một bản.
set -u
INTERVAL_HOURS="${BACKUP_INTERVAL_HOURS:-24}"
# 0 = giữ mọi bản. Đặt số lớn hơn 0 mới bật tự xóa bản cũ.
KEEP="${BACKUP_KEEP:-0}"

backup_once() {
  stamp=$(date -u +%Y%m%dT%H%M%SZ)
  # Database TRƯỚC, tệp SAU: tệp tải lên giữa hai bước chỉ bị thừa trong gói, không làm database trỏ vào tệp thiếu.
  # Ghi ra tên .part rồi mới đổi tên, để bản dở dang không bao giờ bị nhầm là bản dùng được.
  if pg_dump -Fc -f "/backups/db-$stamp.dump.part" teamboard_prod &&
    tar -C /data/uploads -czf "/backups/uploads-$stamp.tar.gz.part" . &&
    mv "/backups/uploads-$stamp.tar.gz.part" "/backups/uploads-$stamp.tar.gz" &&
    mv "/backups/db-$stamp.dump.part" "/backups/db-$stamp.dump"; then
    echo "backup: đã tạo $stamp"
  else
    echo "backup: LỖI khi tạo $stamp (tệp .part còn lại trong backups là bản hỏng)" >&2
    return 1
  fi
  if [ "$KEEP" -gt 0 ]; then
    prune
  fi
}

# Chỉ gọi sau khi bản mới đã tạo xong, và chỉ đụng tệp đúng mẫu tên trong /backups.
prune() {
  ls -1 /backups/db-????????T??????Z.dump | sort -r | tail -n "+$((KEEP + 1))" | while read -r old; do
    old_stamp=${old#/backups/db-}
    old_stamp=${old_stamp%.dump}
    rm -f -- "/backups/db-$old_stamp.dump" "/backups/uploads-$old_stamp.tar.gz"
    echo "backup: đã xóa bản cũ $old_stamp"
  done
}

if [ "${1:-}" = "once" ]; then
  backup_once
  exit
fi

while true; do
  # Khởi động lại container không tạo thêm bản: chỉ sao lưu khi bản mới nhất đã cũ.
  if [ -z "$(find /backups -name 'db-*.dump' -mmin "-$((INTERVAL_HOURS * 60))")" ]; then
    backup_once
  fi
  sleep 600
done
