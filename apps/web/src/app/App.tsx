import { AuthSync } from '@/features/auth/components/AuthSync'
import { AppRouter } from './router'

export default function App() {
  return (
    <>
      <AuthSync />
      <AppRouter />
    </>
  )
}
