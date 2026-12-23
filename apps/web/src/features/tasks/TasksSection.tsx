import type { Project } from '@teamboard/contracts'
import { Link } from 'react-router'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { Workspace } from '@/features/workspaces/api'
import { TaskForm } from './components/TaskForm'
import { useAssignableMembers, useCreateTask } from './hooks'
import { canEditTasks } from './permissions'
import { TaskList } from './TaskList'

// Mục Công việc trong trang chi tiết dự án: form tạo (người được phép) và danh sách theo dự án.
export function TasksSection({ workspace, project }: { workspace: Workspace; project: Project }) {
  const canCreate = canEditTasks(workspace) && project.archivedAt === null
  const members = useAssignableMembers(workspace.id, canCreate)
  const create = useCreateTask(workspace.id, project.id)

  return (
    <section aria-labelledby="tasks-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="tasks-heading" className="text-xl font-semibold">Công việc</h2>
        <Link
          to={`/workspaces/${workspace.id}/projects/${project.id}/board`}
          className={cn(buttonVariants({ variant: 'outline' }))}
        >
          Xem dạng bảng
        </Link>
      </div>

      {canCreate && (
        <div className="max-w-2xl space-y-3 rounded-lg border p-4">
          <h3 className="font-medium">Tạo công việc mới</h3>
          <TaskForm
            action="create"
            idPrefix="create-task"
            submitLabel="Tạo công việc"
            pendingLabel="Đang tạo…"
            members={members.data ?? []}
            submit={body => create.mutateAsync(body)}
          />
        </div>
      )}

      <TaskList
        workspaceId={workspace.id}
        projectId={project.id}
        idPrefix="project-tasks"
        emptyHint={
          canCreate
            ? 'Hãy tạo công việc đầu tiên cho dự án này.'
            : project.effectiveArchived
              ? 'Dự án đang được lưu trữ. Chọn “Tất cả” hoặc “Đã lưu trữ” để xem công việc cũ.'
              : 'Thành viên có quyền chỉnh sửa sẽ tạo công việc cho dự án.'
        }
      />
    </section>
  )
}
