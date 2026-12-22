// Phân trang theo docs/API.md mục 6: list trả { data: [...], meta }.
export type PageMeta = { page: number; limit: number; total: number; totalPages: number }
export type Page<T> = { data: T[]; meta: PageMeta }
