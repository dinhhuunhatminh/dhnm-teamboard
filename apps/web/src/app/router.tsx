import { Navigate, Route, Routes } from 'react-router'
import { LoginPage } from '@/features/auth/pages/LoginPage'
import { RegisterPage } from '@/features/auth/pages/RegisterPage'
import { WorkspaceListPage } from '@/features/workspaces/pages/WorkspaceListPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { AppLayout } from './layouts/AppLayout'
import { AuthLayout } from './layouts/AuthLayout'
import { UiStatesPage } from './pages/UiStatesPage'

export function AppRouter() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="/" element={<Navigate to="/workspaces" replace />} />
        <Route path="/workspaces" element={<WorkspaceListPage />} />
        {import.meta.env.DEV && (
          <Route path="/dev/ui-states" element={<UiStatesPage />} />
        )}
      </Route>
      <Route element={<AuthLayout />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
