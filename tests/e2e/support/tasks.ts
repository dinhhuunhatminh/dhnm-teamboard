import { expect, type Page } from '@playwright/test'
import { writeHeaders } from './projects.js'

export type TaskInput = {
  title: string
  description?: string
  status?: 'todo' | 'in_progress' | 'done'
  assigneeUserId?: string | null
  dueDate?: string | null
}

export async function createTaskViaApi(
  page: Page,
  workspaceId: string,
  projectId: string,
  input: TaskInput,
): Promise<{ id: string; version: number }> {
  const res = await page.request.post(`/api/workspaces/${workspaceId}/projects/${projectId}/tasks`, {
    headers: await writeHeaders(page),
    data: { description: '', status: 'todo', assigneeUserId: null, dueDate: null, ...input },
  })
  expect(res.status()).toBe(201)
  return (await res.json()).data as { id: string; version: number }
}

export async function userIdOf(page: Page): Promise<string> {
  return (await (await page.request.get('/api/auth/session')).json()).data.user.id as string
}

export const taskList = (page: Page) => page.getByRole('list', { name: 'Danh sách công việc' })
