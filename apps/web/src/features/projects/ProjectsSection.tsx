import { useState } from 'react'
import { Link } from 'react-router'
import { EmptyState } from '@/components/feedback/EmptyState'
import { ErrorState } from '@/components/feedback/ErrorState'
import { LoadingState } from '@/components/feedback/LoadingState'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ArchivedBadge } from '@/features/workspaces/components/WorkspaceBadges'
import type { Workspace } from '@/features/workspaces/api'
import type { ArchiveFilter, Project, ProjectListParams } from './api'
import { ProjectForm } from './components/ProjectForm'
import { describeProjectError } from './errorMessages'
import { useCreateProject, useProjects } from './hooks'
import { canManageProjects } from './permissions'

const SELECT_CLASS =
  'h-9 rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none dark:bg-input/30'

const ARCHIVE_LABELS: Record<ArchiveFilter, string> = {
  active: 'Đang hoạt động',
  archived: 'Đã lưu trữ',
  all: 'Tất cả',
}

export function ProjectsSection({ workspace }: { workspace: Workspace }) {
  const [params, setParams] = useState<ProjectListParams>({ page: 1, q: '', archive: 'active' })
  const [draft, setDraft] = useState('')
  const projects = useProjects(workspace.id, params)
  const create = useCreateProject(workspace.id)
  const showCreate = canManageProjects(workspace)
  const meta = projects.data?.meta
  const filtered = params.q !== '' || params.archive !== 'active'

  return (
    <section aria-labelledby="projects-heading" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="projects-heading" className="text-xl font-semibold">Dự án</h2>
        <div className="flex flex-wrap items-end gap-3">
          <form
            role="search"
            className="flex items-end gap-2"
            onSubmit={event => {
              event.preventDefault()
              setParams(current => ({ ...current, q: draft.trim(), page: 1 }))
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="project-search">Tìm dự án</Label>
              <Input
                id="project-search"
                value={draft}
                maxLength={100}
                autoComplete="off"
                onChange={event => setDraft(event.target.value)}
              />
            </div>
            <Button type="submit" variant="outline">Tìm</Button>
          </form>
          <div className="space-y-2">
            <Label htmlFor="project-archive-filter">Trạng thái dự án</Label>
            <select
              id="project-archive-filter"
              className={SELECT_CLASS}
              value={params.archive}
              onChange={event => setParams(current => ({ ...current, archive: event.target.value as ArchiveFilter, page: 1 }))}
            >
              {(Object.keys(ARCHIVE_LABELS) as ArchiveFilter[]).map(value => (
                <option key={value} value={value}>{ARCHIVE_LABELS[value]}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {showCreate && (
        <div className="max-w-xl space-y-3 rounded-lg border p-4">
          <h3 className="font-medium">Tạo dự án mới</h3>
          <ProjectForm
            action="create"
            idPrefix="create-project"
            submitLabel="Tạo dự án"
            pendingLabel="Đang tạo…"
            submit={values => create.mutateAsync(values)}
            onSuccess={() => {
              // Dự án mới nằm ở đầu danh sách "đang hoạt động": đưa người dùng về đúng chỗ để thấy ngay.
              setDraft('')
              setParams({ page: 1, q: '', archive: 'active' })
            }}
          />
        </div>
      )}

      {projects.isPending ? (
        <LoadingState message="Đang tải danh sách dự án…" />
      ) : projects.isError && !projects.data ? (
        <ErrorState
          title="Không tải được danh sách dự án"
          description={describeProjectError(projects.error, 'load')}
          onRetry={() => void projects.refetch()}
        />
      ) : projects.data!.data.length === 0 ? (
        <EmptyState
          title={filtered ? 'Không có dự án nào khớp' : 'Chưa có dự án nào'}
          description={
            filtered
              ? 'Thử đổi từ khóa hoặc bộ lọc trạng thái.'
              : workspace.archivedAt
                ? 'Nhóm đã được lưu trữ. Chọn “Tất cả” hoặc “Đã lưu trữ” để xem các dự án cũ.'
                : showCreate
                  ? 'Hãy tạo dự án đầu tiên cho nhóm này.'
                  : 'Quản trị viên hoặc chủ sở hữu sẽ tạo dự án cho nhóm.'
          }
        />
      ) : (
        <ul className="divide-y rounded-lg border" aria-label="Danh sách dự án">
          {projects.data!.data.map(project => (
            <ProjectRow key={project.id} project={project} />
          ))}
        </ul>
      )}

      {meta && meta.totalPages > 1 && (
        <nav aria-label="Phân trang dự án" className="flex items-center justify-between gap-3">
          <Button
            type="button"
            variant="outline"
            disabled={params.page <= 1}
            onClick={() => setParams(current => ({ ...current, page: current.page - 1 }))}
          >
            Trang trước
          </Button>
          <span className="text-sm text-muted-foreground">Trang {meta.page} / {meta.totalPages}</span>
          <Button
            type="button"
            variant="outline"
            disabled={params.page >= meta.totalPages}
            onClick={() => setParams(current => ({ ...current, page: current.page + 1 }))}
          >
            Trang sau
          </Button>
        </nav>
      )}
    </section>
  )
}

function ProjectRow({ project }: { project: Project }) {
  return (
    <li className="p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link
          to={`/workspaces/${project.workspaceId}/projects/${project.id}`}
          className="font-medium underline-offset-4 hover:underline"
        >
          {project.name}
        </Link>
        {project.effectiveArchived && <ArchivedBadge />}
      </div>
      {project.description && (
        <p className="mt-1 line-clamp-2 whitespace-pre-line text-sm text-muted-foreground">{project.description}</p>
      )}
      <p className="mt-1 text-xs text-muted-foreground">
        Tạo bởi {project.createdBy.email} · {new Date(project.createdAt).toLocaleDateString('vi-VN')}
      </p>
    </li>
  )
}
