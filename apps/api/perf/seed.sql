-- Dữ liệu lớn (bịa) để đo hiệu năng. Chỉ chạy trên database teamboard_perf đã migrate và còn trống.
-- Quy mô: 200 người, 20 nhóm, 145 dự án, 100.000 việc, 200.000 bình luận, 500.000 dòng nhật ký, 100.000 thông báo.
\set ON_ERROR_STOP on

DO $$
BEGIN
  IF current_database() NOT LIKE 'teamboard\_perf%' THEN
    RAISE EXCEPTION 'Từ chối: chỉ chạy trên database tên teamboard_perf*';
  END IF;
  IF EXISTS (SELECT 1 FROM users) THEN
    RAISE EXCEPTION 'Từ chối: database đã có dữ liệu';
  END IF;
END $$;

BEGIN;

-- UUID v4 hợp lệ sinh cố định từ một chuỗi (API kiểm định dạng UUID).
CREATE FUNCTION pg_temp.id(seed text) RETURNS uuid LANGUAGE sql IMMUTABLE
  AS $body$ SELECT overlay(overlay(md5(seed) placing '4' from 13) placing '8' from 17)::uuid $body$;

-- id sinh từ md5 để chạy lại trên database mới cho ra đúng dữ liệu cũ.
INSERT INTO users (id, email, password_hash)
SELECT pg_temp.id('u' || i), 'perf' || i || '@teamboard.test', 'chua-dat' FROM generate_series(1, 200) i;

INSERT INTO workspaces (id, name)
SELECT pg_temp.id('w' || i), 'Nhóm đo ' || i FROM generate_series(1, 20) i;

-- Nhóm 1 lớn (100 người, perf1 là chủ); 19 nhóm còn lại mỗi nhóm 6 người, đều có perf1.
INSERT INTO memberships (workspace_id, user_id, role)
SELECT pg_temp.id('w1'), pg_temp.id('u' || i), CASE WHEN i = 1 THEN 'owner' WHEN i <= 5 THEN 'admin' ELSE 'member' END
FROM generate_series(1, 100) i;
INSERT INTO memberships (workspace_id, user_id, role)
SELECT pg_temp.id('w' || w), pg_temp.id('u' || CASE WHEN m = 0 THEN 1 ELSE 100 + (w - 2) * 5 + m END),
       CASE WHEN m = 0 THEN 'owner' ELSE 'member' END
FROM generate_series(2, 20) w, generate_series(0, 5) m;

-- Nhóm 1 có 50 dự án, mỗi nhóm khác 5.
INSERT INTO projects (id, workspace_id, name, created_by, created_at)
SELECT pg_temp.id('p' || w || '-' || p), pg_temp.id('w' || w), 'Dự án ' || p, pg_temp.id('u1'), now() - (p || ' hours')::interval
FROM generate_series(1, 20) w, generate_series(1, 50) p
WHERE w = 1 OR p <= 5;

-- Nhóm 1: 50.000 việc (1.000 mỗi dự án). Các nhóm khác: khoảng 2.632 việc mỗi nhóm.
INSERT INTO tasks (id, workspace_id, project_id, title, status, created_by, assignee_user_id, due_date, created_at, updated_at, position)
SELECT pg_temp.id('t' || i),
       pg_temp.id('w' || w),
       pg_temp.id('p' || w || '-' || p),
       'Công việc số ' || i || ' ' || (ARRAY['báo cáo', 'thiết kế', 'kiểm thử', 'triển khai', 'họp khách'])[1 + i % 5],
       (ARRAY['todo', 'in_progress', 'done'])[1 + i % 3],
       pg_temp.id('u1'),
       CASE WHEN i % 10 = 0 THEN NULL
            WHEN w = 1 THEN pg_temp.id('u' || (1 + i % 100))
            ELSE pg_temp.id('u' || (100 + (w - 2) * 5 + 1 + i % 5)) END,
       CASE WHEN i % 4 = 0 THEN NULL ELSE current_date + (i % 90 - 45) END,
       now() - (i || ' seconds')::interval,
       now() - (i || ' seconds')::interval,
       (i % 100000) * 16
FROM (
  SELECT i,
         CASE WHEN i <= 50000 THEN 1 ELSE 2 + i % 19 END AS w,
         CASE WHEN i <= 50000 THEN 1 + i % 50 ELSE 1 + i % 5 END AS p
  FROM generate_series(1, 100000) i
) s;

INSERT INTO task_comments (id, task_id, author_id, body, created_at)
SELECT pg_temp.id('c' || i), pg_temp.id('t' || (1 + i % 100000)), pg_temp.id('u1'), 'Bình luận ' || i,
       now() - (i || ' seconds')::interval
FROM generate_series(1, 200000) i;

INSERT INTO task_activities (id, workspace_id, task_id, actor_id, type, created_at)
SELECT pg_temp.id('a' || i), t.workspace_id, t.id, pg_temp.id('u1'), 'title_changed', now() - ((500000 - i) || ' seconds')::interval
FROM generate_series(1, 500000) i
JOIN tasks t ON t.id = pg_temp.id('t' || (1 + i % 100000))
ORDER BY i;

-- perf1 nhận 20.000 thông báo (một nửa chưa đọc); phần còn lại chia cho người khác.
INSERT INTO notifications (id, recipient_id, actor_id, workspace_id, task_id, type, read_at, created_at)
SELECT pg_temp.id('n' || i),
       pg_temp.id('u' || CASE WHEN i <= 20000 THEN 1 ELSE 2 + i % 99 END),
       pg_temp.id('u' || CASE WHEN i <= 20000 THEN 2 ELSE 1 END),
       pg_temp.id('w1'), pg_temp.id('t' || (1 + i % 50000)), 'comment_added',
       CASE WHEN i % 2 = 0 THEN now() END,
       now() - (i || ' seconds')::interval
FROM generate_series(1, 100000) i;

COMMIT;

ANALYZE;
