import { Navigate, Route, Routes } from 'react-router'
import { GuestOnly } from '@/features/auth/components/GuestOnly'
import { RequireAuth } from '@/features/auth/components/RequireAuth'
import { LoginPage } from '@/features/auth/pages/LoginPage'
import { RegisterPage } from '@/features/auth/pages/RegisterPage'
import { AcceptInvitationPage } from '@/features/invitations/AcceptInvitationPage'
import { AccountPage } from '@/features/auth/pages/AccountPage'
import { NotificationsPage } from '@/features/notifications/NotificationsPage'
import { BoardPage } from '@/features/tasks/pages/BoardPage'
import { MyTasksPage } from '@/features/tasks/pages/MyTasksPage'
import { TaskDetailPage } from '@/features/tasks/pages/TaskDetailPage'
import { ProjectDetailPage } from '@/features/projects/pages/ProjectDetailPage'
import { WorkspaceDetailPage } from '@/features/workspaces/pages/WorkspaceDetailPage'
import { WorkspaceListPage } from '@/features/workspaces/pages/WorkspaceListPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { AppLayout } from './layouts/AppLayout'
import { AuthLayout } from './layouts/AuthLayout'
import { UiStatesPage } from './pages/UiStatesPage'

export function AppRouter() {
  return (
    <Routes>
      {/* Trang riêng tư: chưa đăng nhập thì chuyển về /login. Quyền thật vẫn do backend kiểm ở mỗi request. */}
      <Route element={<RequireAuth />}>
        <Route element={<AppLayout />}>
          <Route path="/" element={<Navigate to="/workspaces" replace />} />
          <Route path="/workspaces" element={<WorkspaceListPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/account" element={<AccountPage />} />
          <Route path="/workspaces/:workspaceId" element={<WorkspaceDetailPage />} />
          <Route path="/workspaces/:workspaceId/projects/:projectId" element={<ProjectDetailPage />} />
          <Route path="/workspaces/:workspaceId/projects/:projectId/board" element={<BoardPage />} />
          <Route path="/workspaces/:workspaceId/tasks/:taskId" element={<TaskDetailPage />} />
          <Route path="/workspaces/:workspaceId/my-tasks" element={<MyTasksPage />} />
          {import.meta.env.DEV && (
            <Route path="/dev/ui-states" element={<UiStatesPage />} />
          )}
        </Route>
      </Route>
      {/* Trang dành cho khách: đã đăng nhập thì chuyển đi tiếp. */}
      <Route element={<GuestOnly />}>
        <Route element={<AuthLayout />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
        </Route>
      </Route>
      {/* Trang nhận lời mời: ai cũng mở được (có thể chưa đăng nhập); trang tự xử lý token và đường quay lại. */}
      <Route element={<AuthLayout />}>
        <Route path="/invitations/accept" element={<AcceptInvitationPage />} />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
