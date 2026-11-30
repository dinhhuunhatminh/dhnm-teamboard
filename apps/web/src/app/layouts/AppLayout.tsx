import { LayoutGrid } from 'lucide-react'
import { Link, NavLink, Outlet } from 'react-router'
import { Button, buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export function AppLayout() {
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
      >
        Đến nội dung chính
      </a>

      <header className="border-b">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <Link to="/workspaces" className="rounded-sm text-xl font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
            TeamBoard
          </Link>
          <nav aria-label="Tài khoản">
            <Button asChild variant="outline" size="sm">
              <Link to="/login">Đăng nhập</Link>
            </Button>
          </nav>
        </div>
      </header>

      <div className="mx-auto w-full max-w-7xl flex-1 md:flex">
        <aside className="border-b p-4 md:w-56 md:shrink-0 md:border-r md:border-b-0">
          <nav aria-label="Điều hướng chính">
            <NavLink
              to="/workspaces"
              end
              className={({ isActive }) => cn(
                buttonVariants({ variant: isActive ? 'secondary' : 'ghost' }),
                'w-full justify-start',
              )}
            >
              <LayoutGrid aria-hidden="true" />
              Workspace
            </NavLink>
          </nav>
          {import.meta.env.DEV && (
            <nav aria-label="Phát triển" className="mt-4 border-t pt-4">
              <p className="mb-2 px-4 text-xs font-medium text-muted-foreground">Phát triển</p>
              <NavLink
                to="/dev/ui-states"
                className={({ isActive }) => cn(
                  buttonVariants({ variant: isActive ? 'secondary' : 'ghost' }),
                  'w-full justify-start',
                )}
              >
                Trạng thái giao diện
              </NavLink>
            </nav>
          )}
        </aside>

        <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 p-4 outline-none sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
