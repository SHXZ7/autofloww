import { Suspense } from 'react'
import ResetPassword from '../../../components/auth/ResetPassword'
import { AuthLoading } from '../../../components/auth/AuthShell'

function ResetPasswordContent() {
  return <ResetPassword />
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<AuthLoading />}>
      <ResetPasswordContent />
    </Suspense>
  )
}
