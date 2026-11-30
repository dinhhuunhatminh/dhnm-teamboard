import { Link, Outlet } from 'react-router'

export function AuthLayout() {
  return (
    <div className="min-h-dvh bg-muted/30 px-4 py-8 sm:py-12">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
      >
        Đến nội dung chính
      </a>

      <header className="mx-auto mb-8 max-w-md text-center">
        <Link to="/workspaces" className="rounded-sm text-2xl font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
          TeamBoard
        </Link>
        <p className="mt-2 text-sm text-muted-foreground">Quản lý công việc cùng nhóm.</p>
      </header>

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-md rounded-xl border bg-card p-6 text-card-foreground shadow-sm outline-none sm:p-8">
        <Outlet />
      </main>
    </div>
  )
}
