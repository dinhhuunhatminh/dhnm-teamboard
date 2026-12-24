import { sql, type AnyColumn, type SQL } from 'drizzle-orm'

// Index sắp giảm dần của dự án được tạo "DESC NULLS LAST" (xem drizzle/). ORDER BY phải viết đúng như vậy, nếu viết
// "DESC" trơn (mặc định NULLS FIRST) thì PostgreSQL bỏ qua index và sắp xếp lại toàn bộ dòng, dù cột NOT NULL.
export const newestFirst = (column: AnyColumn): SQL => sql`${column} desc nulls last`
// Chiều ngược lại của cùng index (quét lùi).
export const oldestFirst = (column: AnyColumn): SQL => sql`${column} asc nulls first`
